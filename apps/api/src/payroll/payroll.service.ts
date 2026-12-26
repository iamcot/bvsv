import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import {
  DEFAULT_INSURANCE,
  allocateByMinutes,
  cleanDeductionItems,
  computePay,
  daysInMonth,
  hasPermission,
  payoutAmount,
  sumDeductionItems,
  type DeductionItems,
  type InsuranceRates,
} from '@bvsv/shared';
import { BookLockService } from '../book-lock/book-lock.service.js';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, toDate, uniq } from '../common/http.js';
import { maskCode } from '../employees/employees.service.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere } from '../scope/scope-where.js';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const monthOf = (m: string): string => {
  if (!MONTH.test(m)) throw new BadRequestException('Tháng phải có dạng YYYY-MM');
  return m;
};
export const monthBounds = (m: string) => ({
  first: `${m}-01`,
  last: `${m}-${String(daysInMonth(m)).padStart(2, '0')}`,
});
export const num = (d: { toString(): string } | null | undefined): number =>
  d == null ? 0 : Number(d.toString());

type Opt<T> = T | null | undefined;
export interface RateFields {
  name: string;
  basis: 'monthly' | 'hourly';
  amount: number;
  standardHours: number;
  nightPercent: number;
  overtimePercent: number;
  note?: Opt<string>;
  isActive?: boolean;
}
export type Allocation = Record<
  string,
  { minutes: number; salary: number; allowance: number; insurance: number }
>;

/**
 * Tiền lương (C5/C7): danh mục mức lương, mức lương và phụ cấp theo nhân viên, công tính lương từ công ngày,
 * bảng lương ước tính theo chi nhánh-tháng (nháp → duyệt). Công chưa khóa chặn việc duyệt. Mọi truy vấn theo phạm vi quyền.
 */
@Injectable()
export class PayrollService {
  constructor(
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly book: BookLockService,
  ) {}
  private get db() {
    return getPrisma();
  }

  // ---- danh mục mức lương ----
  async listRates() {
    const rows = await this.db.wageRate.findMany({ orderBy: [{ isActive: 'desc' }, { code: 'asc' }] });
    return rows.map((r) => ({
      ...r,
      amount: num(r.amount),
      standardHours: num(r.standardHours),
      nightPercent: num(r.nightPercent),
      overtimePercent: num(r.overtimePercent),
    }));
  }
  async createRate(a: AuthContext, b: RateFields & { code: string }, ip?: string) {
    const row = await uniq(
      this.db.wageRate.create({
        data: {
          code: b.code,
          name: b.name,
          basis: b.basis,
          amount: b.amount,
          standardHours: b.standardHours,
          nightPercent: b.nightPercent,
          overtimePercent: b.overtimePercent,
          note: b.note ?? null,
        },
      }),
      'Mã mức lương đã tồn tại',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'wage_rate.create',
      entity: 'wage_rate',
      entityId: row.id,
      after: { code: b.code, amount: b.amount },
      ip,
    });
    return row;
  }
  async updateRate(a: AuthContext, id: string, b: Partial<RateFields>, ip?: string) {
    found(await this.db.wageRate.findUnique({ where: { id } }), 'Không tìm thấy mức lương');
    const row = await this.db.wageRate.update({ where: { id }, data: b });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'wage_rate.update',
      entity: 'wage_rate',
      entityId: id,
      after: b,
      ip,
    });
    return row;
  }

  // ---- mức lương nhân viên ----
  private async employee(a: AuthContext, id: string) {
    return found(
      await this.db.employee.findFirst({
        where: { AND: [{ id }, employeeWhere(a.scope)] },
        select: { id: true },
      }),
      'Không tìm thấy nhân viên',
    );
  }
  async listEmployeeWages(a: AuthContext, q: { employeeId?: string; orgUnitId?: string }) {
    const rows = await this.db.employeeWage.findMany({
      where: {
        employee: {
          AND: [employeeWhere(a.scope), ...(q.orgUnitId ? [{ orgUnitId: q.orgUnitId }] : [])],
          ...(q.employeeId ? { id: q.employeeId } : {}),
        },
      },
      orderBy: [{ employeeId: 'asc' }, { fromDate: 'desc' }],
      take: 1000,
      include: {
        wageRate: true,
        employee: {
          select: { code: true, orgUnit: { select: { name: true } }, person: { select: { fullName: true } } },
        },
      },
    });
    const sens = hasPermission(a.permissions, 'people.sensitive.read');
    return rows.map((r) => ({
      id: r.id,
      employeeId: r.employeeId,
      employeeCode: sens ? r.employee.code : maskCode(r.employee.code),
      employeeName: r.employee.person.fullName,
      orgUnitName: r.employee.orgUnit.name,
      wageRateId: r.wageRateId,
      rateCode: r.wageRate.code,
      rateName: r.wageRate.name,
      rateAmount: num(r.wageRate.amount),
      amountOverride: r.amountOverride === null ? null : num(r.amountOverride),
      effectiveAmount: r.amountOverride === null ? num(r.wageRate.amount) : num(r.amountOverride),
      basis: r.wageRate.basis,
      insured: r.insured,
      fromDate: fromDate(r.fromDate) as string,
      toDate: fromDate(r.toDate),
      note: r.note,
    }));
  }
  /** Gán mức lương từ `fromDate`: dòng đang mở được đóng vào ngày trước đó; không sửa đè lịch sử. */
  async setEmployeeWage(
    a: AuthContext,
    b: {
      employeeId: string;
      wageRateId: string;
      amountOverride?: number | null;
      insured?: boolean;
      fromDate: string;
      note?: Opt<string>;
    },
    ip?: string,
  ) {
    await this.employee(a, b.employeeId);
    found(
      await this.db.wageRate.findFirst({ where: { id: b.wageRateId, isActive: true } }),
      'Mức lương không dùng được',
    );
    await this.book.assertEditable('payroll', b.fromDate, null, a.user.id);
    const from = toDate(b.fromDate);
    const row = await this.db.$transaction(async (tx) => {
      const open = await tx.employeeWage.findMany({
        where: { employeeId: b.employeeId, OR: [{ toDate: null }, { toDate: { gte: from } }] },
      });
      if (open.some((o) => o.fromDate >= from))
        throw new ConflictException('Đã có mức lương bắt đầu từ ngày này hoặc muộn hơn');
      for (const o of open)
        await tx.employeeWage.update({
          where: { id: o.id },
          data: { toDate: new Date(from.getTime() - 86_400_000) },
        });
      return tx.employeeWage.create({
        data: {
          employeeId: b.employeeId,
          wageRateId: b.wageRateId,
          amountOverride: b.amountOverride ?? null,
          insured: b.insured ?? true,
          fromDate: from,
          note: b.note ?? null,
          createdBy: a.user.id,
        },
      });
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee_wage.set',
      entity: 'employee_wage',
      entityId: row.id,
      after: { employeeId: b.employeeId, wageRateId: b.wageRateId, fromDate: b.fromDate },
      ip,
    });
    return { id: row.id };
  }

  // ---- phụ cấp ----
  async listAllowances(a: AuthContext, q: { employeeId?: string; orgUnitId?: string }) {
    const rows = await this.db.employeeAllowance.findMany({
      where: {
        employee: {
          AND: [employeeWhere(a.scope), ...(q.orgUnitId ? [{ orgUnitId: q.orgUnitId }] : [])],
          ...(q.employeeId ? { id: q.employeeId } : {}),
        },
      },
      orderBy: [{ employeeId: 'asc' }, { fromDate: 'desc' }],
      take: 1000,
      include: { employee: { select: { code: true, person: { select: { fullName: true } } } } },
    });
    const sens = hasPermission(a.permissions, 'people.sensitive.read');
    return rows.map((r) => ({
      id: r.id,
      employeeId: r.employeeId,
      employeeCode: sens ? r.employee.code : maskCode(r.employee.code),
      employeeName: r.employee.person.fullName,
      name: r.name,
      amount: num(r.amount),
      fromDate: fromDate(r.fromDate) as string,
      toDate: fromDate(r.toDate),
      note: r.note,
    }));
  }
  async createAllowance(
    a: AuthContext,
    b: {
      employeeId: string;
      name: string;
      amount: number;
      fromDate: string;
      toDate?: Opt<string>;
      note?: Opt<string>;
    },
    ip?: string,
  ) {
    await this.employee(a, b.employeeId);
    if (b.toDate && b.toDate < b.fromDate) throw new BadRequestException('Ngày kết thúc trước ngày bắt đầu');
    await this.book.assertEditable('payroll', b.fromDate, b.toDate ?? '9999-12-31', a.user.id);
    const row = await this.db.employeeAllowance.create({
      data: {
        employeeId: b.employeeId,
        name: b.name,
        amount: b.amount,
        fromDate: toDate(b.fromDate),
        toDate: b.toDate ? toDate(b.toDate) : null,
        note: b.note ?? null,
        createdBy: a.user.id,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee_allowance.create',
      entity: 'employee_allowance',
      entityId: row.id,
      after: { employeeId: b.employeeId, name: b.name, amount: b.amount },
      ip,
    });
    return { id: row.id };
  }
  async updateAllowance(
    a: AuthContext,
    id: string,
    b: { name?: string; amount?: number; toDate?: Opt<string>; note?: Opt<string> },
    ip?: string,
  ) {
    const cur = found(
      await this.db.employeeAllowance.findUnique({ where: { id } }),
      'Không tìm thấy phụ cấp',
    );
    await this.employee(a, cur.employeeId);
    await this.book.assertEditable('payroll', cur.fromDate, cur.toDate ?? '9999-12-31', a.user.id);
    if (b.toDate && b.toDate < (fromDate(cur.fromDate) as string))
      throw new BadRequestException('Ngày kết thúc trước ngày bắt đầu');
    await this.db.employeeAllowance.update({
      where: { id },
      data: {
        ...(b.name !== undefined ? { name: b.name } : {}),
        ...(b.amount !== undefined ? { amount: b.amount } : {}),
        ...(b.toDate !== undefined ? { toDate: b.toDate ? toDate(b.toDate) : null } : {}),
        ...(b.note !== undefined ? { note: b.note } : {}),
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee_allowance.update',
      entity: 'employee_allowance',
      entityId: id,
      after: b,
      ip,
    });
    return { id };
  }
  async removeAllowance(a: AuthContext, id: string, ip?: string) {
    const cur = found(
      await this.db.employeeAllowance.findUnique({ where: { id } }),
      'Không tìm thấy phụ cấp',
    );
    await this.employee(a, cur.employeeId);
    await this.book.assertEditable('payroll', cur.fromDate, cur.toDate ?? '9999-12-31', a.user.id);
    await this.db.employeeAllowance.delete({ where: { id } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee_allowance.delete',
      entity: 'employee_allowance',
      entityId: id,
      ip,
    });
    return { id };
  }

  // ---- công tính lương ----
  private async insurance(): Promise<InsuranceRates> {
    const s = await this.db.setting.findUnique({ where: { key: 'payroll.insurance' } });
    const v = (s?.value ?? {}) as Partial<InsuranceRates>;
    return {
      employeePercent:
        typeof v.employeePercent === 'number' ? v.employeePercent : DEFAULT_INSURANCE.employeePercent,
      employerPercent:
        typeof v.employerPercent === 'number' ? v.employerPercent : DEFAULT_INSURANCE.employerPercent,
    };
  }

  /** Gom công ngày trong tháng theo nhân viên (giờ, giờ đêm, giờ lễ quy đổi, giờ theo mục tiêu, ngày chưa khóa). */
  private async gatherWork(employeeIds: string[], month: string) {
    const { first, last } = monthBounds(month);
    const [days, holidays] = await Promise.all([
      employeeIds.length
        ? this.db.attendanceDay.findMany({
            where: {
              employeeId: { in: employeeIds },
              workDate: { gte: toDate(first), lte: toDate(last) },
              site: { isTest: false }, // công tại mục tiêu thử không tính lương
              employee: { isTest: false }, // nhân viên thử không tính lương
            },
            select: {
              employeeId: true,
              siteId: true,
              workDate: true,
              workedMinutes: true,
              nightMinutes: true,
              lockedAt: true,
            },
          })
        : [],
      this.db.holiday.findMany({ where: { date: { gte: toDate(first), lte: toDate(last) } } }),
    ]);
    const mult = new Map(holidays.map((h) => [fromDate(h.date) as string, num(h.multiplier)]));
    const out = new Map<
      string,
      {
        workedMinutes: number;
        nightMinutes: number;
        holidayExtraHours: number;
        workDays: number;
        unlockedDays: number;
        siteMinutes: Record<string, number>;
      }
    >();
    for (const d of days) {
      let w = out.get(d.employeeId);
      if (!w)
        out.set(
          d.employeeId,
          (w = {
            workedMinutes: 0,
            nightMinutes: 0,
            holidayExtraHours: 0,
            workDays: 0,
            unlockedDays: 0,
            siteMinutes: {},
          }),
        );
      w.workedMinutes += d.workedMinutes;
      w.nightMinutes += d.nightMinutes;
      if (d.workedMinutes > 0) w.workDays += 1;
      if (!d.lockedAt) w.unlockedDays += 1;
      w.siteMinutes[d.siteId] = (w.siteMinutes[d.siteId] ?? 0) + d.workedMinutes;
      const m = mult.get(fromDate(d.workDate) as string);
      if (m && m > 1) w.holidayExtraHours += (d.workedMinutes / 60) * (m - 1);
    }
    return out;
  }

  /** Công tính lương: tổng hợp công tháng của nhân viên, chưa cần có mức lương. */
  async timesheet(a: AuthContext, q: { month: string; orgUnitId?: string }) {
    monthOf(q.month);
    const { first, last } = monthBounds(q.month);
    const emps = await this.db.employee.findMany({
      where: {
        AND: [
          employeeWhere(a.scope),
          ...(q.orgUnitId ? [{ orgUnitId: q.orgUnitId }] : []),
          {
            OR: [
              { days: { some: { workDate: { gte: toDate(first), lte: toDate(last) } } } },
              {
                isTest: false,
                staffPunches: { some: { workDate: { gte: toDate(first), lte: toDate(last) } } },
              },
            ],
          },
        ],
      },
      select: {
        id: true,
        code: true,
        orgUnit: { select: { id: true, name: true } },
        person: { select: { fullName: true } },
      },
      orderBy: { code: 'asc' },
      take: 3000,
    });
    const work = await this.gatherWork(
      emps.map((e) => e.id),
      q.month,
    );
    // Công tự chấm của cán bộ: mỗi ngày có lượt chấm là 1 công, chỉ hiện số, không tính tiền.
    const punched = await this.db.staffPunch.groupBy({
      by: ['employeeId', 'workDate'],
      where: {
        employeeId: { in: emps.map((e) => e.id) },
        workDate: { gte: toDate(first), lte: toDate(last) },
        employee: { isTest: false },
      },
    });
    const staffDays = new Map<string, number>();
    for (const p of punched) staffDays.set(p.employeeId, (staffDays.get(p.employeeId) ?? 0) + 1);
    const sens = hasPermission(a.permissions, 'people.sensitive.read');
    const rows = emps.map((e) => {
      const w = work.get(e.id);
      return {
        employeeId: e.id,
        employeeCode: sens ? e.code : maskCode(e.code),
        employeeName: e.person.fullName,
        orgUnitId: e.orgUnit.id,
        orgUnitName: e.orgUnit.name,
        workDays: w?.workDays ?? 0,
        staffDays: staffDays.get(e.id) ?? 0,
        workedHours: Math.round(((w?.workedMinutes ?? 0) / 60) * 100) / 100,
        nightHours: Math.round(((w?.nightMinutes ?? 0) / 60) * 100) / 100,
        holidayExtraHours: Math.round((w?.holidayExtraHours ?? 0) * 100) / 100,
        unlockedDays: w?.unlockedDays ?? 0,
        sites: Object.keys(w?.siteMinutes ?? {}).length,
      };
    });
    return {
      month: q.month,
      rows,
      totals: {
        employees: rows.length,
        workedHours: Math.round(rows.reduce((n, r) => n + r.workedHours, 0) * 100) / 100,
        unlockedDays: rows.reduce((n, r) => n + r.unlockedDays, 0),
      },
    };
  }

  // ---- bảng lương ----
  private async unitInScope(a: AuthContext, id: string) {
    if (!a.scope.unitIds.has(id)) throw found(null, 'Không tìm thấy đơn vị');
  }

  async listRuns(a: AuthContext, q: { month: string }) {
    monthOf(q.month);
    const runs = await this.db.payrollRun.findMany({
      where: { month: q.month, orgUnitId: { in: [...a.scope.unitIds] } },
      include: { orgUnit: { select: { id: true, code: true, name: true } }, lines: true },
      orderBy: { orgUnit: { code: 'asc' } },
    });
    return runs.map((r) => ({
      id: r.id,
      month: r.month,
      status: r.status,
      orgUnitId: r.orgUnit.id,
      orgUnitName: r.orgUnit.name,
      unlockedDays: r.unlockedDays,
      employees: r.lines.length,
      gross: r.lines.reduce((n, l) => n + num(l.gross), 0),
      net: r.lines.reduce((n, l) => n + num(l.net), 0),
      employerInsurance: r.lines.reduce((n, l) => n + num(l.employerInsurance), 0),
      computedAt: r.computedAt.toISOString(),
      approvedAt: r.approvedAt?.toISOString() ?? null,
    }));
  }

  /** Tính (hoặc tính lại) bảng lương nháp. Không cho tính lại bảng đã duyệt. Khoản trừ nhập tay được giữ lại. */
  async compute(a: AuthContext, b: { month: string; orgUnitId: string }, ip?: string) {
    monthOf(b.month);
    await this.unitInScope(a, b.orgUnitId);
    await this.book.assertMonthEditable('payroll', b.month, a.user.id);
    const existing = await this.db.payrollRun.findUnique({
      where: { orgUnitId_month: { orgUnitId: b.orgUnitId, month: b.month } },
      include: {
        lines: {
          select: {
            employeeId: true,
            deduction: true,
            deductionNote: true,
            deductionItems: true,
            extraPay: true,
            payUnitId: true,
            payChannelId: true,
          },
        },
      },
    });
    if (existing?.status === 'approved')
      throw new ConflictException('Bảng lương đã duyệt, mở lại trước khi tính lại');
    const { first, last } = monthBounds(b.month);
    const lastD = toDate(last);
    const firstD = toDate(first);

    const emps = await this.db.employee.findMany({
      where: {
        orgUnitId: b.orgUnitId,
        OR: [
          { days: { some: { workDate: { gte: firstD, lte: lastD } } } },
          {
            wages: {
              some: { fromDate: { lte: lastD }, OR: [{ toDate: null }, { toDate: { gte: firstD } }] },
            },
            status: 'active',
          },
        ],
      },
      select: { id: true, code: true },
      orderBy: { code: 'asc' },
    });
    const ids = emps.map((e) => e.id);
    const [work, wages, allowances, ins, profiles] = await Promise.all([
      this.gatherWork(ids, b.month),
      this.db.employeeWage.findMany({
        where: {
          employeeId: { in: ids },
          fromDate: { lte: lastD },
          OR: [{ toDate: null }, { toDate: { gte: firstD } }],
        },
        include: { wageRate: true },
        orderBy: { fromDate: 'desc' },
      }),
      this.db.employeeAllowance.findMany({
        where: {
          employeeId: { in: ids },
          fromDate: { lte: lastD },
          OR: [{ toDate: null }, { toDate: { gte: firstD } }],
        },
      }),
      this.insurance(),
      this.db.employeePayProfile.findMany({
        where: { employeeId: { in: ids } },
        select: { employeeId: true, payUnitId: true, payChannelId: true },
      }),
    ]);
    const profileOf = new Map(profiles.map((p) => [p.employeeId, p]));
    const wageOf = new Map<string, (typeof wages)[number]>();
    for (const w of wages) if (!wageOf.has(w.employeeId)) wageOf.set(w.employeeId, w); // mới nhất trong tháng
    const allowOf = new Map<string, number>();
    for (const x of allowances) allowOf.set(x.employeeId, (allowOf.get(x.employeeId) ?? 0) + num(x.amount));
    const keep = new Map((existing?.lines ?? []).map((l) => [l.employeeId, l]));

    const now = this.clock.now();
    let unlockedDays = 0;
    const lines = emps.map((e) => {
      const w = work.get(e.id);
      const wage = wageOf.get(e.id);
      const warnings: string[] = [];
      if (!wage) warnings.push('Chưa có mức lương');
      if (w?.unlockedDays) warnings.push(`${w.unlockedDays} ngày công chưa khóa`);
      unlockedDays += w?.unlockedDays ?? 0;
      const amount = wage
        ? wage.amountOverride === null
          ? num(wage.wageRate.amount)
          : num(wage.amountOverride)
        : 0;
      const totals = {
        workedMinutes: w?.workedMinutes ?? 0,
        nightMinutes: w?.nightMinutes ?? 0,
        holidayExtraHours: Math.round((w?.holidayExtraHours ?? 0) * 100) / 100,
      };
      const prev = keep.get(e.id);
      const allowance = allowOf.get(e.id) ?? 0;
      // Khoản trừ chi tiết và thu nhập khác do kế toán nhập: giữ nguyên khi tính lại. Bảng cũ chỉ có tổng khoản trừ thì giữ tổng.
      const items: DeductionItems | null = prev?.deductionItems
        ? cleanDeductionItems(prev.deductionItems)
        : null;
      const deduction = items ? sumDeductionItems(items) : prev ? num(prev.deduction) : 0;
      const extraPay = prev ? num(prev.extraPay) : 0;
      const profile = profileOf.get(e.id);
      const pay = computePay(
        {
          basis: wage?.wageRate.basis ?? 'monthly',
          amount,
          standardHours: wage ? num(wage.wageRate.standardHours) : 208,
          nightPercent: wage ? num(wage.wageRate.nightPercent) : 30,
          overtimePercent: wage ? num(wage.wageRate.overtimePercent) : 150,
          insured: wage?.insured ?? false,
        },
        totals,
        allowance,
        deduction,
        ins,
      );
      const siteMinutes = w?.siteMinutes ?? {};
      const salaryParts = allocateByMinutes(
        pay.basePay + pay.overtimePay + pay.nightPay + pay.holidayPay,
        siteMinutes,
      );
      const allowParts = allocateByMinutes(allowance, siteMinutes);
      const insParts = allocateByMinutes(pay.employerInsurance, siteMinutes);
      const allocation: Allocation = {};
      for (const [sid, minutes] of Object.entries(siteMinutes))
        if (minutes > 0)
          allocation[sid] = {
            minutes,
            salary: salaryParts[sid] ?? 0,
            allowance: allowParts[sid] ?? 0,
            insurance: insParts[sid] ?? 0,
          };
      return {
        employeeId: e.id,
        wageRateId: wage?.wageRateId ?? null,
        basis: wage?.wageRate.basis ?? ('monthly' as const),
        rateAmount: amount,
        workedMinutes: totals.workedMinutes,
        nightMinutes: totals.nightMinutes,
        holidayExtraHours: totals.holidayExtraHours,
        workDays: w?.workDays ?? 0,
        basePay: pay.basePay,
        overtimePay: pay.overtimePay,
        nightPay: pay.nightPay,
        holidayPay: pay.holidayPay,
        allowance,
        extraPay,
        gross: pay.gross + extraPay,
        employeeInsurance: pay.employeeInsurance,
        employerInsurance: pay.employerInsurance,
        deduction: pay.deduction,
        deductionNote: prev?.deductionNote ?? null,
        deductionItems: (items ?? undefined) as never,
        net: pay.net + extraPay,
        payAmount: payoutAmount(pay.net + extraPay),
        payUnitId: prev?.payUnitId ?? profile?.payUnitId ?? null,
        payChannelId: prev?.payChannelId ?? profile?.payChannelId ?? null,
        allocation: allocation as never,
        warnings: warnings.length ? warnings : undefined,
      };
    });

    const runId = await this.db.$transaction(async (tx) => {
      const run = existing
        ? await tx.payrollRun.update({ where: { id: existing.id }, data: { unlockedDays, computedAt: now } })
        : await tx.payrollRun.create({
            data: {
              orgUnitId: b.orgUnitId,
              month: b.month,
              unlockedDays,
              computedAt: now,
              createdBy: a.user.id,
            },
          });
      await tx.payrollLine.deleteMany({ where: { runId: run.id } });
      if (lines.length)
        await tx.payrollLine.createMany({ data: lines.map((l) => ({ ...l, runId: run.id })) });
      return run.id;
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: existing ? 'payroll.recompute' : 'payroll.create',
      entity: 'payroll_run',
      entityId: runId,
      after: { month: b.month, orgUnitId: b.orgUnitId, employees: lines.length, unlockedDays },
      ip,
    });
    return this.get(a, runId);
  }

  /** Tính bảng lương nháp cho mọi chi nhánh trong phạm vi có nhân viên (bỏ qua bảng đã duyệt). */
  async computeAll(a: AuthContext, month: string, ip?: string) {
    monthOf(month);
    const units = await this.db.employee.groupBy({
      by: ['orgUnitId'],
      where: { orgUnitId: { in: [...a.scope.unitIds] } },
    });
    const done: string[] = [];
    const skipped: string[] = [];
    for (const u of units) {
      try {
        await this.compute(a, { month, orgUnitId: u.orgUnitId }, ip);
        done.push(u.orgUnitId);
      } catch (e) {
        if (e instanceof ConflictException) skipped.push(u.orgUnitId);
        else throw e;
      }
    }
    return { computed: done.length, skippedApproved: skipped.length };
  }

  private async run(a: AuthContext, id: string) {
    const r = found(await this.db.payrollRun.findUnique({ where: { id } }), 'Không tìm thấy bảng lương');
    await this.unitInScope(a, r.orgUnitId);
    return r;
  }

  async get(a: AuthContext, id: string) {
    const r = await this.run(a, id);
    const [unit, lines] = await Promise.all([
      this.db.orgUnit.findUnique({
        where: { id: r.orgUnitId },
        select: { id: true, code: true, name: true },
      }),
      this.db.payrollLine.findMany({
        where: { runId: id },
        include: { employee: { select: { code: true, person: { select: { fullName: true } } } } },
        orderBy: { employee: { code: 'asc' } },
      }),
    ]);
    const sens = hasPermission(a.permissions, 'people.sensitive.read');
    const rows = lines.map((l) => ({
      id: l.id,
      employeeId: l.employeeId,
      employeeCode: sens ? l.employee.code : maskCode(l.employee.code),
      employeeName: l.employee.person.fullName,
      basis: l.basis,
      rateAmount: num(l.rateAmount),
      workDays: l.workDays,
      workedHours: Math.round((l.workedMinutes / 60) * 100) / 100,
      nightHours: Math.round((l.nightMinutes / 60) * 100) / 100,
      holidayExtraHours: num(l.holidayExtraHours),
      basePay: num(l.basePay),
      overtimePay: num(l.overtimePay),
      nightPay: num(l.nightPay),
      holidayPay: num(l.holidayPay),
      allowance: num(l.allowance),
      gross: num(l.gross),
      employeeInsurance: num(l.employeeInsurance),
      employerInsurance: num(l.employerInsurance),
      deduction: num(l.deduction),
      deductionNote: l.deductionNote,
      deductionItems: cleanDeductionItems(l.deductionItems),
      extraPay: num(l.extraPay),
      payAmount: num(l.payAmount),
      payUnitId: l.payUnitId,
      payChannelId: l.payChannelId,
      net: num(l.net),
      warnings: (l.warnings as string[] | null) ?? [],
    }));
    const sum = (f: (x: (typeof rows)[number]) => number) => rows.reduce((n, x) => n + f(x), 0);
    return {
      id: r.id,
      month: r.month,
      status: r.status,
      orgUnit: unit,
      unlockedDays: r.unlockedDays,
      computedAt: r.computedAt.toISOString(),
      approvedAt: r.approvedAt?.toISOString() ?? null,
      lines: rows,
      totals: {
        employees: rows.length,
        gross: sum((x) => x.gross),
        net: sum((x) => x.net),
        employeeInsurance: sum((x) => x.employeeInsurance),
        employerInsurance: sum((x) => x.employerInsurance),
        deduction: sum((x) => x.deduction),
        noWage: rows.filter((x) => x.warnings.includes('Chưa có mức lương')).length,
      },
    };
  }

  async setDeduction(
    a: AuthContext,
    lineId: string,
    b: { deduction: number; deductionNote?: Opt<string> },
    ip?: string,
  ) {
    const l = found(
      await this.db.payrollLine.findUnique({ where: { id: lineId } }),
      'Không tìm thấy dòng lương',
    );
    const run = await this.run(a, l.runId);
    if (run.status !== 'draft') throw new ConflictException('Bảng lương đã duyệt');
    await this.book.assertMonthEditable('payroll', run.month, a.user.id);
    const net = num(l.gross) - num(l.employeeInsurance) - b.deduction;
    // Nhập một tổng thì ghi vào khoản "Giảm trừ khác"; chi tiết từng khoản nhập ở bảng lương kế toán.
    await this.db.payrollLine.update({
      where: { id: lineId },
      data: {
        deduction: b.deduction,
        deductionNote: b.deductionNote ?? null,
        deductionItems: (b.deduction > 0 ? { other: b.deduction } : {}) as never,
        net,
        payAmount: payoutAmount(net),
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'payroll.deduction',
      entity: 'payroll_line',
      entityId: lineId,
      after: { deduction: b.deduction },
      ip,
    });
    return { id: lineId, net };
  }

  async approve(a: AuthContext, id: string, ip?: string) {
    const r = await this.run(a, id);
    if (r.status === 'approved') return this.get(a, id);
    await this.book.assertMonthEditable('payroll', r.month, a.user.id);
    const { first, last } = monthBounds(r.month);
    const open = await this.db.attendanceDay.count({
      where: {
        lockedAt: null,
        workDate: { gte: toDate(first), lte: toDate(last) },
        employee: { orgUnitId: r.orgUnitId, isTest: false },
        site: { isTest: false },
      },
    });
    if (open > 0) throw new ConflictException(`Còn ${open} ngày công chưa khóa, chưa duyệt được bảng lương`);
    await this.db.payrollRun.update({
      where: { id },
      data: { status: 'approved', approvedBy: a.user.id, approvedAt: this.clock.now(), unlockedDays: 0 },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'payroll.approve',
      entity: 'payroll_run',
      entityId: id,
      after: { month: r.month },
      ip,
    });
    return this.get(a, id);
  }

  async reopen(a: AuthContext, id: string, ip?: string) {
    const r = await this.run(a, id);
    if (r.status === 'draft') return this.get(a, id);
    await this.book.assertMonthEditable('payroll', r.month, a.user.id);
    await this.db.payrollRun.update({
      where: { id },
      data: { status: 'draft', approvedBy: null, approvedAt: null },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'payroll.reopen',
      entity: 'payroll_run',
      entityId: id,
      after: { month: r.month },
      ip,
    });
    return this.get(a, id);
  }
}
