import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import {
  allocateByMinutes,
  emptyCosts,
  hasPermission,
  profitOf,
  totalCost,
  type CostGroups,
} from '@bvsv/shared';
import { BookLockService } from '../book-lock/book-lock.service.js';
import { AuditService } from '../audit/audit.service.js';
import { found } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { contractWhere, siteWhere } from '../scope/scope-where.js';
import { monthBounds, monthOf, num, type Allocation } from './payroll.service.js';

type Opt<T> = T | null | undefined;
const COUNTED = ['approved', 'confirmed', 'sent'] as const;
/** Chi phí quản lý cố định trên mỗi bảo vệ mỗi tháng (đồng); chỉnh được ở Cấu hình chi phí. */
export const DEFAULT_MANAGEMENT_PER_GUARD = 1_263_000;

export interface FinanceFilter {
  orgUnitId?: string;
  customerId?: string;
  siteId?: string;
}
export interface SiteFinanceRow {
  siteId: string;
  siteCode: string;
  siteName: string;
  customerId: string;
  customerName: string;
  orgUnitId: string;
  orgUnitName: string;
  /** Doanh thu chưa VAT từ biên bản nghiệm thu đã duyệt trở lên. */
  revenue: number;
  /** Biên bản còn nháp (chưa tính vào doanh thu). */
  pendingRevenue: number;
  costs: CostGroups;
  cost: number;
  profit: number;
  margin: number | null;
  hours: number;
  /** none = chưa có bảng lương; draft = còn bảng nháp; approved = đã duyệt hết. */
  payroll: 'none' | 'draft' | 'approved';
}

/** Danh sách tháng YYYY-MM từ ngày đến ngày (tối đa 24 tháng). */
export function monthsBetween(from: string, to: string): string[] {
  if (to < from) throw new BadRequestException('Khoảng ngày không hợp lệ');
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const end = to.slice(0, 7);
  for (;;) {
    const k = `${y}-${String(m).padStart(2, '0')}`;
    out.push(k);
    if (k >= end) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (out.length > 24) throw new BadRequestException('Tối đa 24 tháng');
  }
  return out;
}

/**
 * Doanh thu và chi phí theo mục tiêu (C5): doanh thu từ biên bản nghiệm thu; lương, phụ cấp, bảo hiểm từ bảng lương
 * (chia theo giờ công tại mục tiêu); trang bị, quản lý, khác nhập tay theo mục tiêu-tháng. Lợi nhuận quản trị = doanh thu − chi phí.
 * Chi phí quản lý tự tính: mức cố định mỗi bảo vệ có công tại mục tiêu trong tháng (cấu hình), cộng khoản nhập tay.
 */
@Injectable()
export class FinanceService {
  constructor(
    private readonly audit: AuditService,
    private readonly book: BookLockService,
  ) {}
  private get db() {
    return getPrisma();
  }

  async managementPerGuard(): Promise<number> {
    const s = await this.db.setting.findUnique({ where: { key: 'finance.managementPerGuard' } });
    const v = s?.value;
    return typeof v === 'number' && v >= 0 ? v : DEFAULT_MANAGEMENT_PER_GUARD;
  }
  async getSettings() {
    return { managementPerGuard: await this.managementPerGuard() };
  }
  async setSettings(a: AuthContext, b: { managementPerGuard: number }, ip?: string) {
    await this.db.setting.upsert({
      where: { key: 'finance.managementPerGuard' },
      create: { key: 'finance.managementPerGuard', value: b.managementPerGuard, updatedBy: a.user.id },
      update: { value: b.managementPerGuard, updatedBy: a.user.id },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'finance.settings',
      entity: 'setting',
      entityId: 'finance.managementPerGuard',
      after: b,
      ip,
    });
    return this.getSettings();
  }

  /** Báo cáo tài chính chỉ cho người có quyền xem lương/chi phí. */
  assertRead(a: AuthContext) {
    if (!hasPermission(a.permissions, 'payroll.read'))
      throw new ForbiddenException('Bạn không có quyền xem doanh thu, chi phí');
  }

  // ---- chi phí nhập tay ----
  async listCosts(a: AuthContext, q: { month: string; siteId?: string }) {
    monthOf(q.month);
    const rows = await this.db.siteCost.findMany({
      where: {
        month: q.month,
        AND: [{ site: siteWhere(a.scope) }],
        ...(q.siteId ? { siteId: q.siteId } : {}),
      },
      include: { site: { select: { code: true, name: true } } },
      orderBy: [{ site: { code: 'asc' } }, { category: 'asc' }, { createdAt: 'asc' }],
      take: 1000,
    });
    return rows.map((r) => ({
      id: r.id,
      siteId: r.siteId,
      siteCode: r.site.code,
      siteName: r.site.name,
      month: r.month,
      category: r.category,
      amount: num(r.amount),
      note: r.note,
    }));
  }
  private async site(a: AuthContext, id: string) {
    return found(
      await this.db.site.findFirst({ where: { AND: [{ id }, siteWhere(a.scope)] }, select: { id: true } }),
      'Không tìm thấy mục tiêu',
    );
  }
  async createCost(
    a: AuthContext,
    b: {
      siteId: string;
      month: string;
      category: 'equipment' | 'management' | 'other';
      amount: number;
      note?: Opt<string>;
    },
    ip?: string,
  ) {
    monthOf(b.month);
    await this.site(a, b.siteId);
    await this.book.assertMonthEditable('payroll', b.month, a.user.id);
    const row = await this.db.siteCost.create({
      data: {
        siteId: b.siteId,
        month: b.month,
        category: b.category,
        amount: b.amount,
        note: b.note ?? null,
        createdBy: a.user.id,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'site_cost.create',
      entity: 'site_cost',
      entityId: row.id,
      after: { siteId: b.siteId, month: b.month, category: b.category, amount: b.amount },
      ip,
    });
    return { id: row.id };
  }
  async updateCost(
    a: AuthContext,
    id: string,
    b: { category?: 'equipment' | 'management' | 'other'; amount?: number; note?: Opt<string> },
    ip?: string,
  ) {
    const cur = found(await this.db.siteCost.findUnique({ where: { id } }), 'Không tìm thấy khoản chi phí');
    await this.site(a, cur.siteId);
    await this.book.assertMonthEditable('payroll', cur.month, a.user.id);
    await this.db.siteCost.update({ where: { id }, data: b });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'site_cost.update',
      entity: 'site_cost',
      entityId: id,
      after: b,
      ip,
    });
    return { id };
  }
  async removeCost(a: AuthContext, id: string, ip?: string) {
    const cur = found(await this.db.siteCost.findUnique({ where: { id } }), 'Không tìm thấy khoản chi phí');
    await this.site(a, cur.siteId);
    await this.book.assertMonthEditable('payroll', cur.month, a.user.id);
    await this.db.siteCost.delete({ where: { id } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'site_cost.delete',
      entity: 'site_cost',
      entityId: id,
      ip,
    });
    return { id };
  }

  // ---- chi phí văn phòng chi nhánh ----
  /** Các chi nhánh trong phạm vi và số tiền văn phòng của tháng (0 = chưa nhập). */
  async listOffice(a: AuthContext, month: string) {
    monthOf(month);
    const [units, costs, runs] = await Promise.all([
      this.db.orgUnit.findMany({
        where: { id: { in: [...a.scope.unitIds] }, kind: 'branch' },
        select: { id: true, code: true, name: true },
        orderBy: { code: 'asc' },
      }),
      this.db.officeCost.findMany({ where: { month, orgUnitId: { in: [...a.scope.unitIds] } } }),
      this.db.payrollRun.findMany({
        where: { month, orgUnitId: { in: [...a.scope.unitIds] } },
        select: { orgUnitId: true, _count: { select: { lines: true } } },
      }),
    ]);
    const amount = new Map(costs.map((c) => [c.orgUnitId, c]));
    const guards = new Map(runs.map((r) => [r.orgUnitId, r._count.lines]));
    return units.map((u) => ({
      orgUnitId: u.id,
      name: u.name,
      amount: num(amount.get(u.id)?.amount),
      note: amount.get(u.id)?.note ?? null,
      payrollEmployees: guards.get(u.id) ?? 0,
    }));
  }
  async setOffice(
    a: AuthContext,
    b: { orgUnitId: string; month: string; amount: number; note?: Opt<string> },
    ip?: string,
  ) {
    monthOf(b.month);
    if (!a.scope.unitIds.has(b.orgUnitId)) throw found(null, 'Không tìm thấy đơn vị');
    const unit = found(
      await this.db.orgUnit.findUnique({ where: { id: b.orgUnitId } }),
      'Không tìm thấy đơn vị',
    );
    if (unit.kind !== 'branch') throw new BadRequestException('Chỉ nhập chi phí văn phòng cho chi nhánh');
    await this.book.assertMonthEditable('payroll', b.month, a.user.id);
    await this.db.officeCost.upsert({
      where: { orgUnitId_month: { orgUnitId: b.orgUnitId, month: b.month } },
      create: {
        orgUnitId: b.orgUnitId,
        month: b.month,
        amount: b.amount,
        note: b.note ?? null,
        updatedBy: a.user.id,
      },
      update: { amount: b.amount, note: b.note ?? null, updatedBy: a.user.id },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'office_cost.set',
      entity: 'office_cost',
      entityId: `${b.orgUnitId}|${b.month}`,
      after: { amount: b.amount },
      ip,
    });
    return { orgUnitId: b.orgUnitId, month: b.month, amount: b.amount };
  }

  // ---- tổng hợp theo mục tiêu ----
  /** Mỗi mục tiêu: doanh thu, chi phí 5 nhóm (+ khác), lợi nhuận, cộng dồn các tháng. */
  async bySite(a: AuthContext, months: string[], f: FinanceFilter = {}): Promise<SiteFinanceRow[]> {
    months.forEach(monthOf);
    const siteIds = [...a.scope.siteIds];
    const sites = await this.db.site.findMany({
      where: {
        AND: [
          siteWhere(a.scope),
          ...(f.siteId ? [{ id: f.siteId }] : []),
          ...(f.orgUnitId ? [{ orgUnitId: f.orgUnitId }] : []),
          ...(f.customerId ? [{ customerId: f.customerId }] : []),
        ],
      },
      select: {
        id: true,
        code: true,
        name: true,
        customer: { select: { id: true, name: true } },
        orgUnit: { select: { id: true, name: true } },
      },
      orderBy: { code: 'asc' },
    });
    const ok = new Set(sites.map((s) => s.id));
    const rows = new Map<string, SiteFinanceRow>(
      sites.map((s) => [
        s.id,
        {
          siteId: s.id,
          siteCode: s.code,
          siteName: s.name,
          customerId: s.customer.id,
          customerName: s.customer.name,
          orgUnitId: s.orgUnit.id,
          orgUnitName: s.orgUnit.name,
          revenue: 0,
          pendingRevenue: 0,
          costs: emptyCosts(),
          cost: 0,
          profit: 0,
          margin: null,
          hours: 0,
          payroll: 'none',
        },
      ]),
    );

    const perGuard = await this.managementPerGuard();
    const [acc, costs, runs, offices] = await Promise.all([
      this.db.acceptanceReport.findMany({
        where: { month: { in: months }, siteId: { in: siteIds }, contract: contractWhere(a.scope) },
        select: { siteId: true, status: true, amount: true },
      }),
      this.db.siteCost.findMany({ where: { month: { in: months }, siteId: { in: siteIds } } }),
      this.db.payrollRun.findMany({
        where: { month: { in: months } },
        select: {
          id: true,
          status: true,
          orgUnitId: true,
          month: true,
          lines: { select: { allocation: true } },
        },
      }),
      this.db.officeCost.findMany({ where: { month: { in: months } } }),
    ]);
    const officeOf = new Map(offices.map((o) => [`${o.orgUnitId}|${o.month}`, num(o.amount)]));
    for (const r of acc) {
      const row = rows.get(r.siteId);
      if (!row) continue;
      if ((COUNTED as readonly string[]).includes(r.status)) row.revenue += num(r.amount);
      else row.pendingRevenue += num(r.amount);
    }
    for (const c of costs) {
      const row = rows.get(c.siteId);
      if (row) row.costs[c.category] += num(c.amount);
    }
    const state = new Map<string, Set<string>>();
    for (const run of runs) {
      const lines = run.lines.map((l) => (l.allocation ?? {}) as Allocation);
      const guards = lines.filter((al) => Object.values(al).some((v) => v.minutes > 0));
      const office = officeOf.get(`${run.orgUnitId}|${run.month}`) ?? 0;
      const officeShare = guards.length ? Math.round(office / guards.length) : 0;
      for (const al of lines) {
        const minutes = Object.fromEntries(Object.entries(al).map(([sid, v]) => [sid, v.minutes]));
        const mgmt = allocateByMinutes(perGuard, minutes);
        const off = allocateByMinutes(officeShare, minutes);
        for (const [sid, v] of Object.entries(al)) {
          const row = rows.get(sid);
          if (!row || !ok.has(sid)) continue;
          row.costs.salary += v.salary;
          row.costs.allowance += v.allowance;
          row.costs.insurance += v.insurance;
          row.hours += v.minutes / 60;
          row.costs.management += mgmt[sid] ?? 0;
          row.costs.office += off[sid] ?? 0;
          (state.get(sid) ?? state.set(sid, new Set()).get(sid)!).add(run.status);
        }
      }
    }
    for (const row of rows.values()) {
      const st = state.get(row.siteId);
      row.payroll = !st ? 'none' : st.has('draft') ? 'draft' : 'approved';
      row.cost = totalCost(row.costs);
      Object.assign(row, profitOf(row.revenue, row.cost));
      row.hours = Math.round(row.hours * 100) / 100;
    }
    return [...rows.values()].filter((r) => r.revenue || r.pendingRevenue || r.cost || r.hours);
  }

  /** Hiệu quả theo hợp đồng: doanh thu của hợp đồng, chi phí các mục tiêu của hợp đồng chia theo tỷ lệ biên bản nghiệm thu. */
  async byContract(a: AuthContext, months: string[], f: FinanceFilter = {}) {
    const sites = await this.bySite(a, months, f);
    const bySite = new Map(sites.map((s) => [s.siteId, s]));
    const acc = await this.db.acceptanceReport.findMany({
      where: {
        month: { in: months },
        siteId: { in: sites.map((s) => s.siteId) },
        contract: contractWhere(a.scope),
      },
      select: {
        contractId: true,
        siteId: true,
        status: true,
        amount: true,
        contract: {
          select: {
            number: true,
            endDate: true,
            customer: { select: { name: true } },
            orgUnit: { select: { id: true, name: true } },
          },
        },
      },
    });
    const weightAt = new Map<string, number>(); // site → tổng tỷ trọng
    for (const r of acc) weightAt.set(r.siteId, (weightAt.get(r.siteId) ?? 0) + (num(r.amount) || 1));
    type Out = {
      contractId: string;
      number: string;
      customerName: string;
      orgUnitId: string;
      orgUnitName: string;
      revenue: number;
      pendingRevenue: number;
      costs: CostGroups;
      cost: number;
      profit: number;
      margin: number | null;
      sites: number;
    };
    const out = new Map<string, Out & { siteSet: Set<string> }>();
    for (const r of acc) {
      const s = bySite.get(r.siteId);
      if (!s) continue;
      let o = out.get(r.contractId);
      if (!o)
        out.set(
          r.contractId,
          (o = {
            contractId: r.contractId,
            number: r.contract.number,
            customerName: r.contract.customer.name,
            orgUnitId: r.contract.orgUnit.id,
            orgUnitName: r.contract.orgUnit.name,
            revenue: 0,
            pendingRevenue: 0,
            costs: emptyCosts(),
            cost: 0,
            profit: 0,
            margin: null,
            sites: 0,
            siteSet: new Set(),
          }),
        );
      o.siteSet.add(r.siteId);
      if ((COUNTED as readonly string[]).includes(r.status)) o.revenue += num(r.amount);
      else o.pendingRevenue += num(r.amount);
      const share = (num(r.amount) || 1) / (weightAt.get(r.siteId) || 1);
      for (const k of Object.keys(o.costs) as (keyof CostGroups)[]) o.costs[k] += s.costs[k] * share;
    }
    return [...out.values()]
      .map(({ siteSet, ...o }) => {
        for (const k of Object.keys(o.costs) as (keyof CostGroups)[]) o.costs[k] = Math.round(o.costs[k]);
        const cost = totalCost(o.costs);
        return { ...o, sites: siteSet.size, cost, ...profitOf(o.revenue, cost) };
      })
      .sort((x, y) => x.number.localeCompare(y.number));
  }

  /** Tổng hợp một tháng cho trang: theo mục tiêu + tổng + số bảng lương chưa duyệt. */
  async overview(a: AuthContext, month: string, f: FinanceFilter = {}) {
    monthOf(month);
    const rows = await this.bySite(a, [month], f);
    const costs = emptyCosts();
    let revenue = 0;
    let pendingRevenue = 0;
    for (const r of rows) {
      revenue += r.revenue;
      pendingRevenue += r.pendingRevenue;
      for (const k of Object.keys(costs) as (keyof CostGroups)[]) costs[k] += r.costs[k];
    }
    const cost = totalCost(costs);
    const { first, last } = monthBounds(month);
    const runs = await this.db.payrollRun.groupBy({
      by: ['status'],
      where: { month, orgUnitId: { in: [...a.scope.unitIds] } },
      _count: true,
    });
    return {
      month,
      from: first,
      to: last,
      rows,
      totals: { revenue, pendingRevenue, costs, cost, ...profitOf(revenue, cost) },
      payrollRuns: {
        draft: runs.find((r) => r.status === 'draft')?._count ?? 0,
        approved: runs.find((r) => r.status === 'approved')?._count ?? 0,
      },
    };
  }
}
