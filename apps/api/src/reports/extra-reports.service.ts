import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { hasPermission, vnInstant, workDateOf } from '@bvsv/shared';
import { found, fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere } from '../scope/scope-where.js';
import { MAX_REPORT_DAYS } from './reports.service.js';

const isoWeekday = (d: string): number => ((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
const nextDay = (s: string) => new Date(Date.parse(`${s}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10);
const MAX_ITEMS = 5000;

export interface Filter {
  orgUnitId?: string;
  customerId?: string;
  siteId?: string;
}

export type ViolationKind =
  | 'late'
  | 'early'
  | 'absent'
  | 'missing_in'
  | 'missing_out'
  | 'double_checkin'
  | 'out_of_geofence'
  | 'officer_manual_heavy'
  | 'abandon_suspect';
const DAY_KINDS = ['late', 'early', 'absent', 'missing_in', 'missing_out'] as const;
const ALERT_KINDS = ['double_checkin', 'out_of_geofence', 'officer_manual_heavy', 'abandon_suspect'] as const;

/** Các báo cáo bổ sung: quân số thiếu/thừa, nhân sự tăng cường, biến động nhân sự, vi phạm. Tất cả theo phạm vi quyền. */
@Injectable()
export class ExtraReportsService {
  private get db() {
    return getPrisma();
  }

  private assertAccess(a: AuthContext) {
    if (!hasPermission(a.permissions, 'reports.read') && !hasPermission(a.permissions, 'timesheet.read'))
      throw new ForbiddenException('Không đủ quyền');
  }

  private range(from: string, to: string) {
    const days = Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86400_000) + 1;
    if (days < 1 || days > MAX_REPORT_DAYS)
      throw new BadRequestException(`Khoảng ngày từ 1 đến ${MAX_REPORT_DAYS} ngày`);
  }

  /** Mục tiêu trong phạm vi, lọc thêm theo đơn vị (cả cây con), khách hàng, mục tiêu. */
  private async sitesOf(a: AuthContext, f: Filter) {
    if (f.siteId && !a.scope.siteIds.has(f.siteId)) found(null, 'Không tìm thấy mục tiêu');
    const units = await this.db.orgUnit.findMany({ select: { id: true, parentId: true } });
    if (f.orgUnitId && !units.some((u) => u.id === f.orgUnitId)) found(null, 'Không tìm thấy đơn vị');
    const parent = new Map(units.map((u) => [u.id, u.parentId]));
    const inUnit = (id: string) => {
      if (!f.orgUnitId) return true;
      for (let u: string | null | undefined = id, n = 0; u && n < 10; u = parent.get(u), n++)
        if (u === f.orgUnitId) return true;
      return false;
    };
    const rows = await this.db.site.findMany({
      where: {
        id: f.siteId ?? { in: [...a.scope.siteIds] },
        ...(f.customerId ? { customerId: f.customerId } : {}),
      },
      select: { id: true, name: true, orgUnitId: true, customer: { select: { name: true } } },
      orderBy: { name: 'asc' },
    });
    return rows.filter((s) => inUnit(s.orgUnitId));
  }

  /** Nhân viên trong phạm vi (và đơn vị lọc) cho báo cáo nhân sự. */
  private async employeeIdsInUnit(a: AuthContext, orgUnitId?: string) {
    const units = await this.db.orgUnit.findMany({ select: { id: true, parentId: true } });
    const keep = new Set<string>();
    if (orgUnitId) {
      if (!units.some((u) => u.id === orgUnitId)) found(null, 'Không tìm thấy đơn vị');
      const kids = new Map<string, string[]>();
      for (const u of units) if (u.parentId) kids.set(u.parentId, [...(kids.get(u.parentId) ?? []), u.id]);
      const stack = [orgUnitId];
      while (stack.length) {
        const x = stack.pop() as string;
        if (keep.has(x)) continue;
        keep.add(x);
        stack.push(...(kids.get(x) ?? []));
      }
    }
    return {
      where: {
        AND: [employeeWhere(a.scope), orgUnitId ? { orgUnitId: { in: [...keep] } } : {}],
      },
    };
  }

  // ---- 1. Quân số thiếu/thừa theo vị trí × ca ----------------------------
  async staffing(a: AuthContext, q: Filter & { date: string }) {
    this.assertAccess(a);
    const sites = await this.sitesOf(a, q);
    const siteIds = sites.map((s) => s.id);
    if (!siteIds.length) return { date: q.date, rows: [] };
    const day = toDate(q.date);
    const wd = isoWeekday(q.date);
    const [reqs, roster] = await Promise.all([
      this.db.postRequirement.findMany({
        where: {
          post: { siteId: { in: siteIds } },
          fromDate: { lte: day },
          OR: [{ toDate: null }, { toDate: { gte: day } }],
        },
        select: {
          postId: true,
          shiftTemplateId: true,
          weekdays: true,
          headcount: true,
          post: { select: { siteId: true, name: true, sort: true } },
        },
      }),
      this.db.rosterEntry.findMany({
        where: { siteId: { in: siteIds }, workDate: day, status: 'planned' },
        select: {
          id: true,
          siteId: true,
          postId: true,
          shiftTemplateId: true,
          events: { select: { id: true, kind: true, voidsEventId: true } },
        },
      }),
    ]);
    type Cell = {
      siteId: string;
      postId: string | null;
      shiftTemplateId: string;
      required: number | null;
      rostered: number;
      checkedIn: number;
    };
    const cells = new Map<string, Cell>();
    const cell = (siteId: string, postId: string | null, shiftTemplateId: string) => {
      const k = `${siteId}|${postId ?? '-'}|${shiftTemplateId}`;
      let c = cells.get(k);
      if (!c)
        cells.set(k, (c = { siteId, postId, shiftTemplateId, required: null, rostered: 0, checkedIn: 0 }));
      return c;
    };
    for (const r of reqs) {
      if (!(Array.isArray(r.weekdays) ? (r.weekdays as number[]) : []).includes(wd)) continue;
      const c = cell(r.post.siteId, r.postId, r.shiftTemplateId);
      c.required = (c.required ?? 0) + r.headcount;
    }
    for (const e of roster) {
      const c = cell(e.siteId, e.postId, e.shiftTemplateId);
      c.rostered++;
      const voided = new Set(
        e.events.filter((x) => x.kind === 'void' && x.voidsEventId).map((x) => x.voidsEventId),
      );
      if (e.events.some((x) => (x.kind === 'in' || x.kind === 'adjust_in') && !voided.has(x.id)))
        c.checkedIn++;
    }
    const [posts, shifts] = await Promise.all([
      this.db.post.findMany({
        where: { siteId: { in: siteIds } },
        select: { id: true, name: true, sort: true },
      }),
      this.db.shiftTemplate.findMany({ select: { id: true, name: true, startTime: true } }),
    ]);
    const postMap = new Map(posts.map((p) => [p.id, p]));
    const shiftMap = new Map(shifts.map((s) => [s.id, s]));
    const siteMap = new Map(sites.map((s) => [s.id, s]));
    const rows = [...cells.values()]
      .filter((c) => c.required !== null || c.rostered > 0)
      .map((c) => ({
        siteId: c.siteId,
        siteName: siteMap.get(c.siteId)?.name ?? '',
        customerName: siteMap.get(c.siteId)?.customer.name ?? '',
        shift: { id: c.shiftTemplateId, name: shiftMap.get(c.shiftTemplateId)?.name ?? '' },
        postId: c.postId,
        postName: c.postId ? (postMap.get(c.postId)?.name ?? '') : 'Chưa gán vị trí',
        required: c.required,
        rostered: c.rostered,
        checkedIn: c.checkedIn,
        shortage: c.required === null ? 0 : Math.max(0, c.required - c.rostered),
        surplus: c.required === null ? 0 : Math.max(0, c.rostered - c.required),
        _s: `${siteMap.get(c.siteId)?.name}|${postMap.get(c.postId ?? '')?.sort ?? 999}|${shiftMap.get(c.shiftTemplateId)?.startTime}`,
      }))
      .sort((x, y) => x._s.localeCompare(y._s, 'vi'))
      .map(({ _s, ...r }) => (void _s, r));
    return { date: q.date, rows };
  }

  // ---- 2. Nhân sự tăng cường (điều động đến mục tiêu) --------------------
  async reinforcements(a: AuthContext, q: Filter & { from: string; to: string }) {
    this.assertAccess(a);
    this.range(q.from, q.to);
    const sites = await this.sitesOf(a, q);
    const siteMap = new Map(sites.map((s) => [s.id, s]));
    const rows = sites.length
      ? await this.db.dispatch.findMany({
          where: {
            toSiteId: { in: [...siteMap.keys()] },
            status: { in: ['active', 'draft'] },
            fromAt: { gte: vnInstant(q.from, 0), lt: vnInstant(nextDay(q.to), 0) },
          },
          orderBy: { fromAt: 'asc' },
          include: {
            employee: { select: { person: { select: { fullName: true } } } },
            fromSite: { select: { name: true } },
          },
        })
      : [];
    const by = new Map<string, { people: Set<string>; orders: number }>();
    for (const d of rows) {
      const g = by.get(d.toSiteId) ?? { people: new Set<string>(), orders: 0 };
      g.people.add(d.employeeId);
      g.orders++;
      by.set(d.toSiteId, g);
    }
    return {
      from: q.from,
      to: q.to,
      byToSite: [...by.entries()]
        .map(([siteId, g]) => ({
          siteId,
          siteName: siteMap.get(siteId)?.name ?? '',
          people: g.people.size,
          orders: g.orders,
        }))
        .sort((x, y) => y.people - x.people || x.siteName.localeCompare(y.siteName, 'vi')),
      items: rows.map((d) => ({
        id: d.id,
        employeeId: d.employeeId,
        fullName: d.employee.person.fullName,
        fromSiteId: d.fromSiteId,
        fromSiteName: d.fromSite?.name ?? null,
        toSiteId: d.toSiteId,
        toSiteName: siteMap.get(d.toSiteId)?.name ?? '',
        fromAt: d.fromAt.toISOString(),
        toAt: d.toAt.toISOString(),
        workDate: workDateOf(d.fromAt),
        status: d.status,
        reason: d.reason,
      })),
    };
  }

  // ---- 3. Biến động nhân sự ---------------------------------------------
  async workforceChanges(a: AuthContext, q: { from: string; to: string; orgUnitId?: string }) {
    this.assertAccess(a);
    this.range(q.from, q.to);
    const { where } = await this.employeeIdsInUnit(a, q.orgUnitId);
    const range = { gte: toDate(q.from), lte: toDate(q.to) };
    const [periods, assignments] = await Promise.all([
      this.db.employmentPeriod.findMany({
        where: {
          employee: where,
          OR: [{ startDate: range }, { endDate: range }],
        },
        select: {
          employeeId: true,
          startDate: true,
          endDate: true,
          endReason: true,
          note: true,
          employee: { select: { person: { select: { fullName: true } } } },
        },
      }),
      this.db.assignment.findMany({
        where: { employee: where, fromDate: range },
        select: {
          employeeId: true,
          siteId: true,
          fromDate: true,
          site: { select: { name: true } },
          employee: { select: { person: { select: { fullName: true } } } },
        },
      }),
    ]);
    type Item = {
      type: 'hire' | 'leave' | 'transfer';
      employeeId: string;
      fullName: string;
      date: string;
      reason?: string;
      note?: string | null;
      fromUnit?: string | null;
      toUnit?: string | null;
      fromSiteId?: string | null;
      toSiteId?: string;
    };
    const items: Item[] = [];
    const byReason: Record<string, number> = { resigned: 0, abandoned: 0, terminated: 0, contract_end: 0 };
    for (const p of periods) {
      const fullName = p.employee.person.fullName;
      if (p.startDate >= range.gte && p.startDate <= range.lte)
        items.push({
          type: 'hire',
          employeeId: p.employeeId,
          fullName,
          date: fromDate(p.startDate) as string,
        });
      if (p.endDate && p.endDate >= range.gte && p.endDate <= range.lte) {
        const reason = p.endReason ?? 'resigned';
        byReason[reason] = (byReason[reason] ?? 0) + 1;
        items.push({
          type: 'leave',
          employeeId: p.employeeId,
          fullName,
          date: fromDate(p.endDate) as string,
          reason,
          note: p.note,
        });
      }
    }
    // Chuyển mục tiêu: biên chế mới bắt đầu trong kỳ mà người đó đã có biên chế ở mục tiêu khác trước đó.
    if (assignments.length) {
      const prev = await this.db.assignment.findMany({
        where: { employeeId: { in: [...new Set(assignments.map((x) => x.employeeId))] } },
        select: { employeeId: true, siteId: true, fromDate: true, site: { select: { name: true } } },
        orderBy: { fromDate: 'asc' },
      });
      for (const x of assignments) {
        const before = prev.filter(
          (p) => p.employeeId === x.employeeId && p.fromDate < x.fromDate && p.siteId !== x.siteId,
        );
        const last = before.at(-1);
        if (!last) continue;
        items.push({
          type: 'transfer',
          employeeId: x.employeeId,
          fullName: x.employee.person.fullName,
          date: fromDate(x.fromDate) as string,
          fromUnit: last.site.name,
          toUnit: x.site.name,
          fromSiteId: last.siteId,
          toSiteId: x.siteId,
        });
      }
    }
    items.sort((p, r) => p.date.localeCompare(r.date) || p.fullName.localeCompare(r.fullName, 'vi'));
    return {
      from: q.from,
      to: q.to,
      summary: {
        hired: items.filter((i) => i.type === 'hire').length,
        left: items.filter((i) => i.type === 'leave').length,
        transferred: items.filter((i) => i.type === 'transfer').length,
        byReason,
      },
      items,
    };
  }

  // ---- 4. Vi phạm --------------------------------------------------------
  async violations(a: AuthContext, q: Filter & { from: string; to: string; kind?: ViolationKind }) {
    this.assertAccess(a);
    this.range(q.from, q.to);
    const sites = await this.sitesOf(a, q);
    const siteMap = new Map(sites.map((s) => [s.id, s.name]));
    const siteIds = [...siteMap.keys()];
    const range = { gte: toDate(q.from), lte: toDate(q.to) };
    const wantDay = !q.kind || (DAY_KINDS as readonly string[]).includes(q.kind);
    const wantAlert = !q.kind || (ALERT_KINDS as readonly string[]).includes(q.kind);
    type Item = {
      kind: ViolationKind;
      workDate: string;
      siteId: string;
      siteName: string;
      employeeId: string | null;
      fullName: string | null;
      minutes?: number;
      detail?: string;
    };
    const items: Item[] = [];
    const summary: Record<string, number> = {};
    for (const k of [...DAY_KINDS, ...ALERT_KINDS]) summary[k] = 0;
    if (siteIds.length && wantDay) {
      const days = await this.db.attendanceDay.findMany({
        where: {
          siteId: { in: siteIds },
          workDate: range,
          OR: [
            { lateMinutes: { gt: 0 } },
            { earlyMinutes: { gt: 0 } },
            { status: { in: ['absent', 'missing_in', 'missing_out'] } },
          ],
        },
        select: {
          employeeId: true,
          siteId: true,
          workDate: true,
          status: true,
          lateMinutes: true,
          earlyMinutes: true,
          shiftTemplate: { select: { name: true } },
          employee: { select: { person: { select: { fullName: true } } } },
        },
        orderBy: [{ workDate: 'asc' }],
      });
      for (const d of days) {
        const base = {
          workDate: fromDate(d.workDate) as string,
          siteId: d.siteId,
          siteName: siteMap.get(d.siteId) ?? '',
          employeeId: d.employeeId,
          fullName: d.employee.person.fullName,
          detail: d.shiftTemplate.name,
        };
        const push = (kind: ViolationKind, minutes?: number) => {
          if (q.kind && q.kind !== kind) return;
          summary[kind] = (summary[kind] ?? 0) + 1;
          items.push({ kind, ...base, ...(minutes ? { minutes } : {}) });
        };
        if (d.lateMinutes > 0) push('late', d.lateMinutes);
        if (d.earlyMinutes > 0) push('early', d.earlyMinutes);
        if (d.status === 'absent') push('absent');
        if (d.status === 'missing_in') push('missing_in');
        if (d.status === 'missing_out') push('missing_out');
      }
    }
    if (siteIds.length && wantAlert) {
      const alerts = await this.db.alert.findMany({
        where: {
          siteId: { in: siteIds },
          workDate: range,
          kind:
            q.kind && (ALERT_KINDS as readonly string[]).includes(q.kind)
              ? (q.kind as never)
              : { in: [...ALERT_KINDS] },
        },
        select: {
          kind: true,
          siteId: true,
          workDate: true,
          employeeId: true,
          createdBy: true,
          note: true,
          employee: { select: { person: { select: { fullName: true } } } },
        },
        orderBy: { workDate: 'asc' },
      });
      const actors = [...new Set(alerts.flatMap((x) => (x.createdBy ? [x.createdBy] : [])))];
      const users = actors.length
        ? await this.db.user.findMany({ where: { id: { in: actors } }, select: { id: true, fullName: true } })
        : [];
      const userName = new Map(users.map((u) => [u.id, u.fullName]));
      for (const x of alerts) {
        summary[x.kind] = (summary[x.kind] ?? 0) + 1;
        items.push({
          kind: x.kind as ViolationKind,
          workDate: fromDate(x.workDate) as string,
          siteId: x.siteId as string,
          siteName: siteMap.get(x.siteId as string) ?? '',
          employeeId: x.employeeId,
          fullName: x.employee?.person.fullName ?? (x.createdBy ? (userName.get(x.createdBy) ?? null) : null),
          ...(x.note ? { detail: x.note } : {}),
        });
      }
    }
    items.sort((p, r) => p.workDate.localeCompare(r.workDate) || p.siteName.localeCompare(r.siteName, 'vi'));
    return {
      from: q.from,
      to: q.to,
      summary,
      truncated: items.length > MAX_ITEMS,
      items: items.slice(0, MAX_ITEMS),
    };
  }
}
