import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { decryptField, encryptField, hashIdentifier, loadEncryptionKey } from '@bvsv/db';
import {
  cleanDeductionItems,
  payoutAmount,
  payoutPlan,
  sumDeductionItems,
  type DeductionItems,
} from '@bvsv/shared';
import { BookLockService } from '../book-lock/book-lock.service.js';
import { AuditService } from '../audit/audit.service.js';
import { found, uniq } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { parsePayProfileSheet, type ProfileRow } from './pay-profile-sheet.js';
import { monthOf, num } from './payroll.service.js';

type Opt<T> = T | null | undefined;

export interface SheetRow {
  id: string;
  runId: string;
  runStatus: 'draft' | 'approved';
  orgUnitId: string;
  orgUnitName: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  /** Mục tiêu có nhiều giờ công nhất trong tháng. */
  siteName: string | null;
  workedHours: number;
  basePay: number;
  overtimePay: number;
  nightPay: number;
  holidayPay: number;
  allowance: number;
  extraPay: number;
  gross: number;
  employeeInsurance: number;
  deductionItems: DeductionItems;
  deduction: number;
  net: number;
  payAmount: number;
  payUnitId: string | null;
  payChannelId: string | null;
  bankName: string | null;
  accountLast4: string | null;
  hasAccount: boolean;
  warnings: string[];
}

/**
 * Bảng lương theo mẫu kế toán (C7): đơn vị chi, kênh chi, hồ sơ chi trả (tài khoản ngân hàng mã hóa), khoản trừ chi tiết,
 * kế hoạch chi theo đơn vị chi × kênh và nhập hồ sơ từ bảng lương Excel của kế toán.
 * Hệ thống chỉ ghi nhận đơn vị chi, kênh chi để kế toán chia; không suy luận lý do tách. Không có phạt thiếu giờ/công.
 */
@Injectable()
export class PayrollSheetService {
  constructor(
    private readonly audit: AuditService,
    private readonly book: BookLockService,
  ) {}
  private get db() {
    return getPrisma();
  }

  // ---- danh mục đơn vị chi, kênh chi ----
  listUnits() {
    return this.db.payUnit.findMany({
      orderBy: [{ isActive: 'desc' }, { sortOrder: 'asc' }, { code: 'asc' }],
    });
  }
  async createUnit(
    a: AuthContext,
    b: { code: string; name: string; note?: Opt<string>; sortOrder?: number },
    ip?: string,
  ) {
    const row = await uniq(
      this.db.payUnit.create({
        data: { code: b.code, name: b.name, note: b.note ?? null, sortOrder: b.sortOrder ?? 0 },
      }),
      'Mã đơn vị chi đã tồn tại',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'pay_unit.create',
      entity: 'pay_unit',
      entityId: row.id,
      after: { code: b.code },
      ip,
    });
    return row;
  }
  async updateUnit(
    a: AuthContext,
    id: string,
    b: { name?: string; note?: Opt<string>; sortOrder?: number; isActive?: boolean },
    ip?: string,
  ) {
    found(await this.db.payUnit.findUnique({ where: { id } }), 'Không tìm thấy đơn vị chi');
    const row = await this.db.payUnit.update({ where: { id }, data: b });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'pay_unit.update',
      entity: 'pay_unit',
      entityId: id,
      after: b,
      ip,
    });
    return row;
  }

  async listChannels() {
    const rows = await this.db.payChannel.findMany({
      orderBy: [{ isActive: 'desc' }, { sortOrder: 'asc' }, { code: 'asc' }],
    });
    return rows.map((r) => ({ ...r, transferFee: num(r.transferFee) }));
  }
  async createChannel(
    a: AuthContext,
    b: { code: string; name: string; transferFee: number; note?: Opt<string>; sortOrder?: number },
    ip?: string,
  ) {
    const row = await uniq(
      this.db.payChannel.create({
        data: {
          code: b.code,
          name: b.name,
          transferFee: b.transferFee,
          note: b.note ?? null,
          sortOrder: b.sortOrder ?? 0,
        },
      }),
      'Mã kênh chi đã tồn tại',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'pay_channel.create',
      entity: 'pay_channel',
      entityId: row.id,
      after: { code: b.code },
      ip,
    });
    return { ...row, transferFee: num(row.transferFee) };
  }
  async updateChannel(
    a: AuthContext,
    id: string,
    b: { name?: string; transferFee?: number; note?: Opt<string>; sortOrder?: number; isActive?: boolean },
    ip?: string,
  ) {
    found(await this.db.payChannel.findUnique({ where: { id } }), 'Không tìm thấy kênh chi');
    const row = await this.db.payChannel.update({ where: { id }, data: b });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'pay_channel.update',
      entity: 'pay_channel',
      entityId: id,
      after: b,
      ip,
    });
    return { ...row, transferFee: num(row.transferFee) };
  }

  // ---- hồ sơ chi trả của nhân viên ----
  private async employeeInScope(a: AuthContext, employeeId: string) {
    const e = found(
      await this.db.employee.findUnique({
        where: { id: employeeId },
        select: { id: true, orgUnitId: true },
      }),
      'Không tìm thấy nhân viên',
    );
    if (!a.scope.unitIds.has(e.orgUnitId)) throw new ForbiddenException('Nhân viên ngoài phạm vi quản lý');
    return e;
  }

  async getProfile(a: AuthContext, employeeId: string) {
    await this.employeeInScope(a, employeeId);
    const p = await this.db.employeePayProfile.findUnique({ where: { employeeId } });
    return {
      employeeId,
      bankName: p?.bankName ?? null,
      bankBranch: p?.bankBranch ?? null,
      accountLast4: p?.accountLast4 ?? null,
      hasAccount: Boolean(p?.accountEnc),
      insuredWage: p?.insuredWage == null ? null : num(p.insuredWage),
      payUnitId: p?.payUnitId ?? null,
      payChannelId: p?.payChannelId ?? null,
    };
  }

  /** `account`: undefined = giữ nguyên, null hoặc rỗng = xóa, chuỗi = đổi. Số tài khoản mã hóa cột, nhật ký chỉ ghi 4 số cuối. */
  async setProfile(
    a: AuthContext,
    employeeId: string,
    b: {
      bankName?: Opt<string>;
      bankBranch?: Opt<string>;
      account?: Opt<string>;
      insuredWage?: Opt<number>;
      payUnitId?: Opt<string>;
      payChannelId?: Opt<string>;
    },
    ip?: string,
  ) {
    await this.employeeInScope(a, employeeId);
    if (b.payUnitId)
      found(await this.db.payUnit.findUnique({ where: { id: b.payUnitId } }), 'Đơn vị chi không tồn tại');
    if (b.payChannelId)
      found(await this.db.payChannel.findUnique({ where: { id: b.payChannelId } }), 'Kênh chi không tồn tại');
    const data: Record<string, unknown> = { updatedBy: a.user.id };
    for (const k of ['bankName', 'bankBranch', 'insuredWage', 'payUnitId', 'payChannelId'] as const)
      if (b[k] !== undefined) data[k] = b[k] || null;
    if (b.account !== undefined) {
      const digits = (b.account ?? '').replace(/\s/g, '');
      data.accountEnc = digits ? encryptField(digits, loadEncryptionKey()) : null;
      data.accountLast4 = digits ? digits.slice(-4) : null;
    }
    const row = await this.db.employeePayProfile.upsert({
      where: { employeeId },
      create: { employeeId, ...data },
      update: data,
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'pay_profile.update',
      entity: 'employee_pay_profile',
      entityId: row.id,
      after: {
        employeeId,
        accountChanged: b.account !== undefined,
        payUnitId: row.payUnitId,
        payChannelId: row.payChannelId,
      },
      ip,
    });
    return this.getProfile(a, employeeId);
  }

  // ---- bảng lương kế toán ----
  private async runsOf(a: AuthContext, month: string, orgUnitId?: string) {
    monthOf(month);
    if (orgUnitId && !a.scope.unitIds.has(orgUnitId))
      throw new ForbiddenException('Chi nhánh ngoài phạm vi quản lý');
    return this.db.payrollRun.findMany({
      where: { month, orgUnitId: orgUnitId ?? { in: [...a.scope.unitIds] } },
      include: { orgUnit: { select: { id: true, name: true } } },
    });
  }

  async sheet(a: AuthContext, q: { month: string; orgUnitId?: string }) {
    const runs = await this.runsOf(a, q.month, q.orgUnitId);
    const lines = await this.db.payrollLine.findMany({
      where: { runId: { in: runs.map((r) => r.id) } },
      include: {
        employee: {
          select: {
            code: true,
            person: { select: { fullName: true } },
            payProfile: { select: { bankName: true, accountLast4: true, accountEnc: true } },
          },
        },
      },
    });
    const siteIds = new Set<string>();
    const topSite = new Map<string, string>();
    for (const l of lines) {
      const alloc = (l.allocation ?? {}) as Record<string, { minutes: number }>;
      let best: string | null = null;
      for (const [sid, v] of Object.entries(alloc))
        if (!best || v.minutes > (alloc[best]?.minutes ?? 0)) best = sid;
      if (best) {
        topSite.set(l.id, best);
        siteIds.add(best);
      }
    }
    const sites = await this.db.site.findMany({
      where: { id: { in: [...siteIds] } },
      select: { id: true, name: true },
    });
    const siteName = new Map(sites.map((s) => [s.id, s.name]));
    const runOf = new Map(runs.map((r) => [r.id, r]));
    const rows: SheetRow[] = lines
      .map((l): SheetRow => {
        const run = runOf.get(l.runId)!;
        return {
          id: l.id,
          runId: l.runId,
          runStatus: run.status,
          orgUnitId: run.orgUnitId,
          orgUnitName: run.orgUnit.name,
          employeeId: l.employeeId,
          employeeCode: l.employee.code,
          employeeName: l.employee.person.fullName,
          siteName: siteName.get(topSite.get(l.id) ?? '') ?? null,
          workedHours: Math.round((l.workedMinutes / 60) * 100) / 100,
          basePay: num(l.basePay),
          overtimePay: num(l.overtimePay),
          nightPay: num(l.nightPay),
          holidayPay: num(l.holidayPay),
          allowance: num(l.allowance),
          extraPay: num(l.extraPay),
          gross: num(l.gross),
          employeeInsurance: num(l.employeeInsurance),
          deductionItems: cleanDeductionItems(l.deductionItems),
          deduction: num(l.deduction),
          net: num(l.net),
          payAmount: num(l.payAmount),
          payUnitId: l.payUnitId,
          payChannelId: l.payChannelId,
          bankName: l.employee.payProfile?.bankName ?? null,
          accountLast4: l.employee.payProfile?.accountLast4 ?? null,
          hasAccount: Boolean(l.employee.payProfile?.accountEnc),
          warnings: (l.warnings as string[] | null) ?? [],
        };
      })
      .sort(
        (x, y) =>
          x.orgUnitName.localeCompare(y.orgUnitName, 'vi') ||
          (x.siteName ?? '').localeCompare(y.siteName ?? '', 'vi') ||
          x.employeeCode.localeCompare(y.employeeCode),
      );
    const sum = (f: (r: SheetRow) => number) => rows.reduce((n, r) => n + f(r), 0);
    return {
      month: q.month,
      runs: runs.map((r) => ({
        id: r.id,
        orgUnitId: r.orgUnitId,
        orgUnitName: r.orgUnit.name,
        status: r.status,
        unlockedDays: r.unlockedDays,
      })),
      rows,
      totals: {
        employees: rows.length,
        gross: sum((r) => r.gross),
        deduction: sum((r) => r.deduction),
        net: sum((r) => r.net),
        payAmount: sum((r) => r.payAmount),
        noUnit: rows.filter((r) => !r.payUnitId && r.payAmount > 0).length,
        noChannel: rows.filter((r) => !r.payChannelId && r.payAmount > 0).length,
        noAccount: rows.filter((r) => !r.hasAccount && r.payAmount > 0).length,
      },
    };
  }

  private async lineInScope(a: AuthContext, lineId: string) {
    const l = found(
      await this.db.payrollLine.findUnique({ where: { id: lineId } }),
      'Không tìm thấy dòng lương',
    );
    const run = found(
      await this.db.payrollRun.findUnique({ where: { id: l.runId } }),
      'Không tìm thấy bảng lương',
    );
    if (!a.scope.unitIds.has(run.orgUnitId)) throw new ForbiddenException('Bảng lương ngoài phạm vi quản lý');
    return { l, run };
  }

  /** Sửa thu nhập khác và khoản trừ chi tiết (chỉ khi bảng lương còn nháp). Thực nhận và tiền chuyển khoản tính lại. */
  async updateLine(
    a: AuthContext,
    lineId: string,
    b: { extraPay?: number; deductionItems?: unknown; deductionNote?: Opt<string> },
    ip?: string,
  ) {
    const { l, run } = await this.lineInScope(a, lineId);
    if (run.status !== 'draft') throw new ConflictException('Bảng lương đã duyệt, mở lại trước khi sửa');
    await this.book.assertMonthEditable('payroll', run.month, a.user.id);
    const items =
      b.deductionItems === undefined
        ? cleanDeductionItems(l.deductionItems)
        : cleanDeductionItems(b.deductionItems);
    const deduction =
      b.deductionItems === undefined && !l.deductionItems ? num(l.deduction) : sumDeductionItems(items);
    const extraPay = b.extraPay ?? num(l.extraPay);
    const gross = num(l.gross) - num(l.extraPay) + extraPay;
    const net = gross - num(l.employeeInsurance) - deduction;
    await this.db.payrollLine.update({
      where: { id: lineId },
      data: {
        extraPay,
        gross,
        deduction,
        deductionItems: items as never,
        deductionNote: b.deductionNote === undefined ? l.deductionNote : b.deductionNote || null,
        net,
        payAmount: payoutAmount(net),
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'payroll.line.update',
      entity: 'payroll_line',
      entityId: lineId,
      after: { extraPay, deduction },
      ip,
    });
    return { id: lineId, gross, deduction, net, payAmount: payoutAmount(net) };
  }

  /** Gán đơn vị chi, kênh chi cho nhiều dòng (kể cả bảng đã duyệt: đây là cách chi tiền, không đổi số tiền). `undefined` giữ nguyên. */
  async assign(
    a: AuthContext,
    b: { lineIds: string[]; payUnitId?: Opt<string>; payChannelId?: Opt<string>; saveAsDefault?: boolean },
    ip?: string,
  ) {
    if (b.payUnitId)
      found(await this.db.payUnit.findUnique({ where: { id: b.payUnitId } }), 'Đơn vị chi không tồn tại');
    if (b.payChannelId)
      found(await this.db.payChannel.findUnique({ where: { id: b.payChannelId } }), 'Kênh chi không tồn tại');
    const lines = await this.db.payrollLine.findMany({
      where: { id: { in: b.lineIds } },
      select: { id: true, employeeId: true, run: { select: { orgUnitId: true, month: true } } },
    });
    if (lines.length !== new Set(b.lineIds).size)
      throw new BadRequestException('Có dòng lương không tồn tại');
    for (const l of lines)
      if (!a.scope.unitIds.has(l.run.orgUnitId))
        throw new ForbiddenException('Có dòng lương ngoài phạm vi quản lý');
    for (const m of new Set(lines.map((l) => l.run.month)))
      await this.book.assertMonthEditable('payroll', m, a.user.id);
    const data: Record<string, unknown> = {};
    if (b.payUnitId !== undefined) data.payUnitId = b.payUnitId || null;
    if (b.payChannelId !== undefined) data.payChannelId = b.payChannelId || null;
    if (Object.keys(data).length === 0) throw new BadRequestException('Chưa chọn đơn vị chi hoặc kênh chi');
    await this.db.$transaction(async (tx) => {
      await tx.payrollLine.updateMany({ where: { id: { in: lines.map((l) => l.id) } }, data });
      if (b.saveAsDefault)
        for (const l of lines)
          await tx.employeePayProfile.upsert({
            where: { employeeId: l.employeeId },
            create: { employeeId: l.employeeId, updatedBy: a.user.id, ...data },
            update: { updatedBy: a.user.id, ...data },
          });
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'payroll.assign',
      entity: 'payroll_line',
      entityId: lines[0]?.id ?? '-',
      after: { lines: lines.length, ...data, saveAsDefault: Boolean(b.saveAsDefault) },
      ip,
    });
    return { updated: lines.length };
  }

  // ---- kế hoạch chi ----
  async payout(a: AuthContext, q: { month: string; orgUnitId?: string }) {
    const sheet = await this.sheet(a, q);
    const [units, channels] = await Promise.all([this.listUnits(), this.listChannels()]);
    const fee = new Map(channels.map((c) => [c.id, c.transferFee]));
    const groups = payoutPlan(
      sheet.rows.map((r) => ({ payUnitId: r.payUnitId, payChannelId: r.payChannelId, amount: r.payAmount })),
      (c) => (c ? (fee.get(c) ?? 0) : 0),
    );
    const unitName = new Map(units.map((u) => [u.id, u.name]));
    const unitSort = new Map(units.map((u) => [u.id, u.sortOrder]));
    const chName = new Map(channels.map((c) => [c.id, c.code]));
    const chSort = new Map(channels.map((c) => [c.id, c.sortOrder]));
    const rows = groups
      .map((g) => ({
        ...g,
        payUnitName: g.payUnitId ? (unitName.get(g.payUnitId) ?? '?') : 'Chưa gán đơn vị chi',
        payChannelCode: g.payChannelId ? (chName.get(g.payChannelId) ?? '?') : 'Chưa gán kênh',
      }))
      .sort(
        (x, y) =>
          (x.payUnitId ? (unitSort.get(x.payUnitId) ?? 0) : 9999) -
            (y.payUnitId ? (unitSort.get(y.payUnitId) ?? 0) : 9999) ||
          (x.payChannelId ? (chSort.get(x.payChannelId) ?? 0) : 9999) -
            (y.payChannelId ? (chSort.get(y.payChannelId) ?? 0) : 9999),
      );
    return {
      month: q.month,
      groups: rows,
      totals: {
        transfers: rows.reduce((n, g) => n + g.transfers, 0),
        amount: rows.reduce((n, g) => n + g.amount, 0),
        fee: rows.reduce((n, g) => n + g.fee, 0),
        unassigned: sheet.totals.noUnit,
      },
    };
  }

  // ---- xuất Excel theo mẫu kế toán ----
  /** Dữ liệu xuất: có số tài khoản đầy đủ (giải mã) để kế toán chuyển khoản, nên chỉ người có `payroll.write` và có nhật ký. */
  async exportData(a: AuthContext, q: { month: string; orgUnitId?: string }, ip?: string) {
    const sheet = await this.sheet(a, q);
    const key = loadEncryptionKey();
    const emps = await this.db.employee.findMany({
      where: { id: { in: sheet.rows.map((r) => r.employeeId) } },
      select: {
        id: true,
        person: { select: { cccdEnc: true } },
        payProfile: { select: { accountEnc: true } },
      },
    });
    const byEmp = new Map(emps.map((e) => [e.id, e]));
    const rows = sheet.rows.map((r) => {
      const e = byEmp.get(r.employeeId);
      return {
        ...r,
        cccd: e?.person.cccdEnc ? decryptField(e.person.cccdEnc, key) : '',
        account: e?.payProfile?.accountEnc ? decryptField(e.payProfile.accountEnc, key) : '',
      };
    });
    const [units, channels, plan] = await Promise.all([
      this.listUnits(),
      this.listChannels(),
      this.payout(a, q),
    ]);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'payroll.export_sheet',
      entity: 'payroll_run',
      entityId: sheet.runs[0]?.id ?? '-',
      after: { month: q.month, rows: rows.length },
      ip,
    });
    return { month: q.month, rows, units, channels, plan };
  }

  // ---- nhập hồ sơ chi trả từ bảng lương Excel của kế toán ----
  /** `apply = false` chỉ báo kết quả khớp; `true` ghi hồ sơ. Khớp theo CCCD. Nhân viên đang làm trong phạm vi quyền mới được cập nhật. */
  async importProfiles(a: AuthContext, buf: Buffer, apply: boolean, ip?: string) {
    let parsed: ProfileRow[];
    try {
      parsed = await parsePayProfileSheet(buf);
    } catch {
      throw new BadRequestException('Không đọc được file Excel');
    }
    if (parsed.length === 0) throw new BadRequestException('Không thấy dòng nhân viên nào (cần cột CCCD)');
    const key = loadEncryptionKey();
    const byCccd = new Map<string, ProfileRow>();
    for (const r of parsed) byCccd.set(r.cccd, r); // trùng CCCD: lấy dòng cuối
    const hashes = new Map([...byCccd.keys()].map((c) => [hashIdentifier(c, key), c]));
    const persons = await this.db.person.findMany({
      where: { cccdHash: { in: [...hashes.keys()] } },
      select: {
        cccdHash: true,
        employees: {
          where: {
            status: { in: ['active', 'suspended', 'standby'] },
            orgUnitId: { in: [...a.scope.unitIds] },
          },
          select: { id: true },
          take: 1,
        },
      },
    });
    const [units, channels] = await Promise.all([this.listUnits(), this.listChannels()]);
    const chByCode = new Map(channels.map((c) => [c.code.toUpperCase(), c.id]));
    const unByCode = new Map(units.map((u) => [u.code.toUpperCase(), u.id]));
    let matched = 0;
    let updated = 0;
    const unknownChannels = new Set<string>();
    const unknownUnits = new Set<string>();
    for (const p of persons) {
      const emp = p.employees[0];
      const row = byCccd.get(hashes.get(p.cccdHash) ?? '');
      if (!emp || !row) continue;
      matched += 1;
      const chId = row.channelCode ? chByCode.get(row.channelCode) : undefined;
      if (row.channelCode && !chId) unknownChannels.add(row.channelCode);
      const unId = row.unitCode ? unByCode.get(row.unitCode.toUpperCase()) : undefined;
      if (row.unitCode && !unId) unknownUnits.add(row.unitCode);
      if (!apply) continue;
      const data: Record<string, unknown> = { updatedBy: a.user.id };
      if (row.account) {
        data.accountEnc = encryptField(row.account, key);
        data.accountLast4 = row.account.slice(-4);
        if (row.bankName) data.bankName = row.bankName.slice(0, 100);
      }
      if (chId) data.payChannelId = chId;
      if (unId) data.payUnitId = unId;
      await this.db.employeePayProfile.upsert({
        where: { employeeId: emp.id },
        create: { employeeId: emp.id, ...data },
        update: data,
      });
      updated += 1;
    }
    if (apply)
      await this.audit.append({
        actorUserId: a.user.id,
        action: 'pay_profile.import',
        entity: 'employee_pay_profile',
        entityId: '-',
        after: { rows: byCccd.size, matched, updated },
        ip,
      });
    return {
      applied: apply,
      rows: byCccd.size,
      matched,
      notFound: byCccd.size - matched,
      updated,
      unknownChannels: [...unknownChannels],
      unknownUnits: [...unknownUnits],
    };
  }
}
