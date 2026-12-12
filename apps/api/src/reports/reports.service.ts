import { BadRequestException, Injectable } from '@nestjs/common';
import { hasPermission, profitOf, vnInstant, workDateOf } from '@bvsv/shared';
import { Clock } from '../common/clock.js';
import { found, fromDate, toDate } from '../common/http.js';
import { FinanceService, monthsBetween } from '../payroll/finance.service.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { buildKpi } from './kpi.js';
import { scoreKpi } from './kpi-score.js';
import { buildSummary } from './summary.js';

/** Khoảng ngày tối đa của báo cáo tổng quan (một quý). */
export const MAX_REPORT_DAYS = 93;

export interface SummaryQuery {
  from: string;
  to: string;
  orgUnitId?: string;
  siteId?: string;
}

const addDay = (s: string) => new Date(Date.parse(`${s}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10);

@Injectable()
export class ReportsService {
  constructor(
    private readonly clock: Clock,
    private readonly fin: FinanceService,
  ) {}
  private get db() {
    return getPrisma();
  }

  /**
   * Báo cáo tổng quan theo phạm vi quyền: chỉ các mục tiêu trong `scope.siteIds`, lọc thêm theo đơn vị (miền hoặc
   * chi nhánh, lấy cả cây con) và mục tiêu. Trả kèm danh sách đơn vị/mục tiêu dùng cho ô lọc (cũng theo phạm vi).
   */
  async summary(a: AuthContext, q: SummaryQuery) {
    const days = Math.round((toDate(q.to).getTime() - toDate(q.from).getTime()) / 86400_000) + 1;
    if (days < 1 || days > MAX_REPORT_DAYS)
      throw new BadRequestException(`Khoảng ngày từ 1 đến ${MAX_REPORT_DAYS} ngày`);
    if (q.siteId && !a.scope.siteIds.has(q.siteId)) found(null, 'Không tìm thấy mục tiêu');

    const [units, scopedSites] = await Promise.all([
      this.db.orgUnit.findMany({ select: { id: true, parentId: true, kind: true, code: true, name: true } }),
      this.db.site.findMany({
        where: { id: { in: [...a.scope.siteIds] } },
        select: { id: true, code: true, name: true, orgUnitId: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    if (q.orgUnitId && !units.some((u) => u.id === q.orgUnitId)) found(null, 'Không tìm thấy đơn vị');
    const unitById = new Map(units.map((u) => [u.id, u]));
    const ancestors = (id: string): string[] => {
      const out: string[] = [];
      for (let u = unitById.get(id); u; u = u.parentId ? unitById.get(u.parentId) : undefined) out.push(u.id);
      return out;
    };
    const inUnit = (siteUnit: string) => !q.orgUnitId || ancestors(siteUnit).includes(q.orgUnitId);
    const branchSites = scopedSites.filter((s) => inUnit(s.orgUnitId));
    const sites = q.siteId ? branchSites.filter((s) => s.id === q.siteId) : branchSites;
    const siteIds = sites.map((s) => s.id);

    // Đơn vị cho ô lọc: miền/chi nhánh có ít nhất một mục tiêu trong phạm vi.
    const optionUnits = new Set(scopedSites.flatMap((s) => ancestors(s.orgUnitId)));
    const options = {
      units: units
        .filter((u) => u.kind !== 'company' && optionUnits.has(u.id))
        .map((u) => ({ id: u.id, kind: u.kind, code: u.code, name: u.name, parentId: u.parentId }))
        .sort((x, y) => x.name.localeCompare(y.name, 'vi')),
      sites: branchSites.map((s) => ({ id: s.id, code: s.code, name: s.name })),
    };

    const range = { gte: toDate(q.from), lte: toDate(q.to) };
    const today = workDateOf(this.clock.now());
    const instants = { gte: vnInstant(q.from, 0), lt: vnInstant(addDay(q.to), 0) };
    const [reqs, dayGroups, pending, gaps, dispatches, requests] = siteIds.length
      ? await Promise.all([
          this.db.postRequirement.findMany({
            where: {
              post: { siteId: { in: siteIds } },
              fromDate: { lte: toDate(q.to) },
              OR: [{ toDate: null }, { toDate: { gte: toDate(q.from) } }],
            },
            select: {
              shiftTemplateId: true,
              weekdays: true,
              headcount: true,
              fromDate: true,
              toDate: true,
              post: { select: { siteId: true } },
            },
          }),
          this.db.attendanceDay.groupBy({
            by: ['siteId', 'shiftTemplateId', 'workDate', 'status'],
            where: { siteId: { in: siteIds }, workDate: range },
            _count: { _all: true },
            _sum: { workUnits: true },
          }),
          this.db.rosterEntry.groupBy({
            by: ['siteId', 'shiftTemplateId', 'workDate'],
            where: { siteId: { in: siteIds }, workDate: range, status: 'planned', days: { none: {} } },
            _count: { _all: true },
          }),
          this.db.alert.findMany({
            where: { kind: 'post_gap', siteId: { in: siteIds }, workDate: range },
            select: { siteId: true, workDate: true, gapMinutes: true },
          }),
          this.db.dispatch.findMany({
            where: { status: 'active', toSiteId: { in: siteIds }, fromAt: instants },
            select: { toSiteId: true, fromAt: true },
          }),
          this.db.alert.findMany({
            where: { kind: 'staff_request', siteId: { in: siteIds }, workDate: range },
            select: { siteId: true, workDate: true },
          }),
        ])
      : [[], [], [], [], [], []];

    const summary = buildSummary({
      from: q.from,
      to: q.to,
      today,
      sites: sites.map((s) => ({ id: s.id, code: s.code, name: s.name, branchId: s.orgUnitId })),
      branches: units.map((u) => ({ id: u.id, code: u.code, name: u.name })),
      requirements: reqs.map((r) => ({
        siteId: r.post.siteId,
        shiftTemplateId: r.shiftTemplateId,
        weekdays: Array.isArray(r.weekdays) ? (r.weekdays as number[]) : [],
        headcount: r.headcount,
        fromDate: fromDate(r.fromDate) as string,
        toDate: fromDate(r.toDate),
      })),
      days: dayGroups.map((g) => ({
        siteId: g.siteId,
        shiftTemplateId: g.shiftTemplateId,
        workDate: fromDate(g.workDate) as string,
        status: g.status,
        count: g._count._all,
        workUnits: Number(g._sum.workUnits ?? 0),
      })),
      pending: pending.map((g) => ({
        siteId: g.siteId,
        shiftTemplateId: g.shiftTemplateId,
        workDate: fromDate(g.workDate) as string,
        count: g._count._all,
      })),
      gaps: gaps.map((g) => ({
        siteId: g.siteId as string,
        workDate: fromDate(g.workDate) as string,
        gapMinutes: g.gapMinutes,
      })),
      dispatches: dispatches.map((d) => ({ siteId: d.toSiteId, date: workDateOf(d.fromAt) })),
      staffRequests: requests.map((r) => ({
        siteId: r.siteId as string,
        date: fromDate(r.workDate) as string,
      })),
    });
    return { ...summary, options };
  }

  /**
   * KPI theo chi nhánh: đủ quân số, đúng giờ, sự cố, khiếu nại. Sự cố/khiếu nại chưa có nguồn dữ liệu (module D4)
   * thì trả `null` để giao diện hiện "chưa có dữ liệu".
   */
  async kpi(a: AuthContext, q: SummaryQuery) {
    const { options: _options, ...summary } = await this.summary(a, q);
    const siteIds = summary.bySite.map((s) => s.id);
    const groups = siteIds.length
      ? await this.db.attendanceDay.groupBy({
          by: ['siteId', 'status'],
          where: {
            siteId: { in: siteIds },
            workDate: { gte: toDate(q.from), lte: toDate(q.to) },
          },
          _count: { _all: true },
        })
      : [];
    const range = (f: Date, t: Date) => ({ gte: f, lte: t });
    const from = toDate(q.from);
    const to = toDate(q.to);
    const [inc, comp] = siteIds.length
      ? await Promise.all([
          this.db.securityIncident.groupBy({
            by: ['siteId'],
            where: {
              siteId: { in: siteIds },
              occurredAt: range(from, new Date(to.getTime() + 86_400_000 - 1)),
            },
            _count: { _all: true },
          }),
          this.db.customerComplaint.groupBy({
            by: ['siteId'],
            where: { siteId: { in: siteIds }, receivedOn: range(from, to) },
            _count: { _all: true },
          }),
        ])
      : [[], []];
    const kpi = buildKpi({
      summary,
      punctuality: groups.map((g) => ({ siteId: g.siteId, status: g.status, count: g._count._all })),
      incidents: inc.map((g) => ({ siteId: g.siteId, count: g._count._all })),
      complaints: comp.map((g) => ({ siteId: g.siteId, count: g._count._all })),
    });
    const branchIds = kpi.branches.map((b) => b.id);
    const fin = await this.financeKpi(a, q, branchIds);
    const extra = await this.scoreInputs(summary.bySite, branchIds, q);
    const month = q.from.slice(0, 7);
    const notes = branchIds.length
      ? await this.db.kpiExplanation.findMany({ where: { orgUnitId: { in: branchIds }, month } })
      : [];
    const noteOf = new Map(notes.map((n) => [n.orgUnitId, n]));
    const branches = kpi.branches.map((b) => {
      const e = extra.get(b.id);
      const f = fin.finance?.branches[b.id];
      const n = noteOf.get(b.id);
      return {
        ...b,
        inspectionAvg: e?.inspectionAvg ?? null,
        certificateRate: e?.certificateRate ?? null,
        score: scoreKpi({
          sites: b.sites,
          staffingRate: b.staffingRate,
          onTimeRate: b.onTimeRate,
          incidents: b.incidents,
          complaints: b.complaints,
          inspectionAvg: e?.inspectionAvg ?? null,
          margin: f ? f.margin : null,
          certificateRate: e?.certificateRate ?? null,
        }),
        explanation: n ? { text: n.text, updatedAt: n.updatedAt } : null,
      };
    });
    return { ...kpi, branches, explanationMonth: month, ...fin };
  }

  /** Điểm kiểm tra mục tiêu trung bình và tỷ lệ nhân viên có chứng chỉ bảo vệ còn hạn theo chi nhánh. */
  private async scoreInputs(
    bySite: { id: string; branchId: string }[],
    branchIds: string[],
    q: SummaryQuery,
  ) {
    const out = new Map<string, { inspectionAvg: number | null; certificateRate: number | null }>();
    if (!branchIds.length) return out;
    const branchOf = new Map(bySite.map((s) => [s.id, s.branchId]));
    const inspections = bySite.length
      ? await this.db.siteInspection.findMany({
          where: {
            siteId: { in: bySite.map((s) => s.id) },
            inspectDate: { gte: toDate(q.from), lte: toDate(q.to) },
          },
          select: { siteId: true, score: true },
        })
      : [];
    const sums = new Map<string, { sum: number; n: number }>();
    for (const i of inspections) {
      const b = branchOf.get(i.siteId);
      if (!b) continue;
      const e = sums.get(b) ?? { sum: 0, n: 0 };
      e.sum += Number(i.score);
      e.n++;
      sums.set(b, e);
    }
    const employees = await this.db.employee.findMany({
      where: { orgUnitId: { in: branchIds }, status: 'active' },
      select: {
        id: true,
        orgUnitId: true,
        certificates: {
          where: {
            type: { category: 'security' },
            OR: [{ expiresOn: null }, { expiresOn: { gte: toDate(q.to) } }],
          },
          select: { id: true },
          take: 1,
        },
      },
    });
    const emp = new Map<string, { n: number; ok: number }>();
    for (const e of employees) {
      const x = emp.get(e.orgUnitId) ?? { n: 0, ok: 0 };
      x.n++;
      if (e.certificates.length) x.ok++;
      emp.set(e.orgUnitId, x);
    }
    for (const b of branchIds) {
      const s = sums.get(b);
      const e = emp.get(b);
      out.set(b, {
        inspectionAvg: s ? Math.round((s.sum / s.n) * 10) / 10 : null,
        certificateRate: e && e.n ? Math.round((e.ok / e.n) * 1000) / 1000 : null,
      });
    }
    return out;
  }

  /** Ghi giải trình KPI của chi nhánh trong tháng (rỗng = xóa). Chi nhánh phải thuộc phạm vi người ghi. */
  async saveExplanation(a: AuthContext, i: { orgUnitId: string; month: string; text: string }) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(i.month)) throw new BadRequestException('Tháng phải có dạng YYYY-MM');
    if (!a.scope.unitIds.has(i.orgUnitId)) found(null, 'Không tìm thấy đơn vị');
    const text = i.text.trim();
    const key = { orgUnitId_month: { orgUnitId: i.orgUnitId, month: i.month } };
    if (!text) {
      await this.db.kpiExplanation.deleteMany({ where: { orgUnitId: i.orgUnitId, month: i.month } });
      return { ok: true };
    }
    await this.db.kpiExplanation.upsert({
      where: key,
      create: { orgUnitId: i.orgUnitId, month: i.month, text, updatedBy: a.user.id },
      update: { text, updatedBy: a.user.id },
    });
    return { ok: true };
  }

  /** Doanh thu, chi phí, biên lợi nhuận theo chi nhánh (C5); `null` khi người xem không có quyền `payroll.read`. */
  private async financeKpi(a: AuthContext, q: SummaryQuery, branchIds: string[]) {
    if (!hasPermission(a.permissions, 'payroll.read')) return { finance: null };
    const rows = await this.fin.bySite(a, monthsBetween(q.from, q.to), {
      ...(q.siteId ? { siteId: q.siteId } : {}),
    });
    const by = new Map(branchIds.map((id) => [id, { revenue: 0, cost: 0 }]));
    for (const r of rows) {
      const b = by.get(r.orgUnitId);
      if (!b) continue;
      b.revenue += r.revenue;
      b.cost += r.cost;
    }
    const branches = Object.fromEntries(
      [...by].map(([id, v]) => [id, { ...v, ...profitOf(v.revenue, v.cost) }]),
    );
    const revenue = [...by.values()].reduce((n, v) => n + v.revenue, 0);
    const cost = [...by.values()].reduce((n, v) => n + v.cost, 0);
    return { finance: { branches, totals: { revenue, cost, ...profitOf(revenue, cost) } } };
  }
}
