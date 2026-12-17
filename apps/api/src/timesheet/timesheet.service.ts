import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { managersOfUnit, notifyEvent, usersWithRoles } from '@bvsv/core';
import ExcelJS from 'exceljs';
import { BookLockService } from '../book-lock/book-lock.service.js';
import { AuditService } from '../audit/audit.service.js';
import { reject } from '../attendance/attendance.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, toDate } from '../common/http.js';
import { colName } from '../common/xlsx.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere } from '../scope/scope-where.js';

const MAX_RANGE_DAYS = 62;
const dayDiff = (a: string, b: string): number =>
  Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86400_000);

/** `flags` lưu dạng mảng hoặc `{ list, distanceM }`; trả về luôn là mảng chuỗi. */
export function flagList(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : (v as { list?: unknown } | null)?.list;
  return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
}

function addDaysStr(now: Date, n: number): string {
  const v = new Date(now.getTime() + 7 * 3_600_000 + n * 86_400_000);
  return v.toISOString().slice(0, 10);
}

export interface GridQuery {
  from: string;
  to: string;
  orgUnitId?: string;
  siteId?: string;
  q?: string;
  /** '1': chỉ ngày công chưa khóa quá 2 ngày (cho badge menu). */
  unlocked?: '1';
  page: number;
  pageSize: number;
}

@Injectable()
export class TimesheetService {
  constructor(
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly book: BookLockService,
  ) {}
  private get db() {
    return getPrisma();
  }

  private async subtree(rootId: string): Promise<string[]> {
    const all = await this.db.orgUnit.findMany({ select: { id: true, parentId: true } });
    const out = new Set<string>();
    const stack = [rootId];
    while (stack.length) {
      const id = stack.pop() as string;
      if (out.has(id)) continue;
      out.add(id);
      stack.push(...all.filter((u) => u.parentId === id).map((u) => u.id));
    }
    return [...out];
  }

  /**
   * Bảng công lưới nhân viên × ngày cho khoảng ngày tùy ý (tối đa 62 ngày). Một ô = các ca của người đó trong ngày.
   * Ca đã xếp nhưng chưa có công ngày hiện `pending` (chưa tới giờ khóa).
   */
  async grid(a: AuthContext, q: GridQuery) {
    const span = dayDiff(q.from, q.to);
    if (span < 0 || span > MAX_RANGE_DAYS)
      throw new BadRequestException(`Khoảng ngày tối đa ${MAX_RANGE_DAYS + 1} ngày`);
    const now = this.clock.now();
    const scope = { ...a.scope, at: now };
    if (q.siteId && !a.scope.siteIds.has(q.siteId)) found(null, 'Không tìm thấy mục tiêu');
    const units = q.orgUnitId ? await this.subtree(q.orgUnitId) : undefined;
    const range = { gte: toDate(q.from), lte: toDate(q.to) };
    const visible = { OR: [{ siteId: { in: [...a.scope.siteIds] } }, { employee: employeeWhere(scope) }] };

    const dayWhere = {
      AND: [
        { workDate: range },
        q.unlocked
          ? { lockedAt: null, workDate: { ...range, lt: toDate(addDaysStr(this.clock.now(), -2)) } }
          : {},
        visible,
        q.siteId ? { siteId: q.siteId } : {},
        units ? { employee: { orgUnitId: { in: units } } } : {},
        q.q ? { employee: { person: { fullName: { contains: q.q } } } } : {},
      ],
    };
    const rosterWhere = {
      AND: [
        q.unlocked
          ? { id: { in: [] as string[] } }
          : { workDate: range, status: 'planned' as const, days: { none: {} } },
        { OR: [{ siteId: { in: [...a.scope.siteIds] } }, { employee: employeeWhere(scope) }] },
        q.siteId ? { siteId: q.siteId } : {},
        units ? { employee: { orgUnitId: { in: units } } } : {},
        q.q ? { employee: { person: { fullName: { contains: q.q } } } } : {},
      ],
    };
    const [days, pending, holidays] = await Promise.all([
      this.db.attendanceDay.findMany({
        where: dayWhere,
        include: {
          employee: {
            select: {
              id: true,
              code: true,
              person: { select: { fullName: true } },
              orgUnit: { select: { code: true, name: true } },
            },
          },
          shiftTemplate: { select: { code: true } },
          rosterEntry: { select: { source: true, absence: true } },
        },
      }),
      this.db.rosterEntry.findMany({
        where: rosterWhere,
        include: {
          employee: {
            select: {
              id: true,
              code: true,
              person: { select: { fullName: true } },
              orgUnit: { select: { code: true, name: true } },
            },
          },
          shiftTemplate: { select: { code: true } },
        },
      }),
      this.db.holiday.findMany({ where: { date: range } }),
    ]);
    const empIds = [...new Set([...days.map((d) => d.employeeId), ...pending.map((p) => p.employeeId)])];
    const [openRequests, adjustEvents] = empIds.length
      ? await Promise.all([
          this.db.correctionRequest.findMany({
            where: { employeeId: { in: empIds }, workDate: range, status: 'pending' },
            select: { employeeId: true, workDate: true, rosterEntryId: true },
          }),
          this.db.attendanceEvent.findMany({
            where: {
              rosterEntryId: { in: days.map((d) => d.rosterEntryId).filter((x): x is string => !!x) },
              kind: { in: ['adjust_in', 'adjust_out'] },
            },
            select: { rosterEntryId: true },
          }),
        ])
      : [[], []];
    const holidayDates = new Set(holidays.map((h) => fromDate(h.date) as string));
    const adjusted = new Set(adjustEvents.map((e) => e.rosterEntryId));
    const pendingReq = (empId: string, date: string, entryId: string | null): boolean =>
      openRequests.some(
        (r) =>
          r.employeeId === empId &&
          fromDate(r.workDate) === date &&
          (!r.rosterEntryId || !entryId || r.rosterEntryId === entryId),
      );

    type Cell = {
      shift: string;
      status: string;
      workUnits: number;
      workedMinutes: number;
      nightMinutes: number;
      lateMinutes: number;
      earlyMinutes: number;
      locked: boolean;
      siteId: string;
      /** Ký hiệu công (X, P, O, KL, DT, L, TC, MC, VC, GT, BS); null = chưa có gì. N (nghỉ theo lịch) = ô trống. */
      symbol: string | null;
    };
    const rows = new Map<
      string,
      {
        employee: { id: string; code: string; fullName: string; unit: { code: string; name: string } };
        cells: Record<string, Cell[]>;
      }
    >();
    const row = (e: {
      id: string;
      code: string;
      person: { fullName: string };
      orgUnit: { code: string; name: string };
    }) => {
      let r = rows.get(e.id);
      if (!r) {
        r = { employee: { id: e.id, code: e.code, fullName: e.person.fullName, unit: e.orgUnit }, cells: {} };
        rows.set(e.id, r);
      }
      return r;
    };
    const sens = a.permissions.includes('*') || a.permissions.includes('people.sensitive.read');
    for (const d of days) {
      const r = row(d.employee);
      const date = fromDate(d.workDate) as string;
      (r.cells[date] ??= []).push({
        shift: d.shiftTemplate.code,
        status: d.status,
        workUnits: Number(d.workUnits),
        workedMinutes: d.workedMinutes,
        nightMinutes: d.nightMinutes,
        lateMinutes: d.lateMinutes,
        earlyMinutes: d.earlyMinutes,
        locked: d.lockedAt !== null,
        siteId: d.siteId,
        symbol: symbolOf({
          date,
          holiday: holidayDates.has(date),
          absence: d.rosterEntry?.absence ?? null,
          status: d.status,
          pendingRequest: pendingReq(d.employeeId, date, d.rosterEntryId),
          adjusted: d.rosterEntryId ? adjusted.has(d.rosterEntryId) : false,
          extra: d.rosterEntry ? d.rosterEntry.source === 'dispatch' : true,
        }),
      });
    }
    for (const p of pending) {
      const r = row(p.employee);
      const date = fromDate(p.workDate) as string;
      (r.cells[date] ??= []).push({
        shift: p.shiftTemplate.code,
        status: 'pending',
        workUnits: 0,
        workedMinutes: 0,
        nightMinutes: 0,
        lateMinutes: 0,
        earlyMinutes: 0,
        locked: false,
        siteId: p.siteId,
        symbol: symbolOf({
          date,
          holiday: holidayDates.has(date),
          absence: p.absence,
          status: 'pending',
          pendingRequest: pendingReq(p.employeeId, date, p.id),
          adjusted: false,
          extra: p.source === 'dispatch',
        }),
      });
    }
    const list = [...rows.values()].sort((x, y) =>
      x.employee.fullName.localeCompare(y.employee.fullName, 'vi'),
    );
    const total = list.length;
    const page = list.slice((q.page - 1) * q.pageSize, q.page * q.pageSize).map((r) => {
      const all = Object.values(r.cells).flat();
      const count = (s: string): number => all.filter((c) => c.status === s).length;
      return {
        employee: { ...r.employee, code: sens ? r.employee.code : maskCode(r.employee.code) },
        cells: r.cells,
        totals: {
          workUnits: Math.round(all.reduce((n, c) => n + c.workUnits, 0) * 100) / 100,
          workedMinutes: all.reduce((n, c) => n + c.workedMinutes, 0),
          nightMinutes: all.reduce((n, c) => n + c.nightMinutes, 0),
          lateCount: count('late'),
          absentCount: count('absent'),
          missingCount: count('missing_in') + count('missing_out'),
          pendingCount: count('pending'),
        },
      };
    });
    return {
      from: q.from,
      to: q.to,
      holidays: holidays.map((h) => ({
        date: fromDate(h.date),
        name: h.name,
        multiplier: Number(h.multiplier),
      })),
      items: page,
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  /**
   * Xuất bảng công ra Excel cho kế toán: mỗi dòng một nhân viên, cột ngày là số công (hoặc ký hiệu khi không có công),
   * cuối dòng là tổng. Dùng đúng phạm vi quyền và quy tắc che mã của bảng công trên màn hình.
   */
  async exportXlsx(a: AuthContext, q: Omit<GridQuery, 'page' | 'pageSize'>, ip?: string): Promise<Buffer> {
    const g = await this.grid(a, { ...q, page: 1, pageSize: 100_000 });
    const days: string[] = [];
    for (let d = toDate(q.from); d <= toDate(q.to); d = new Date(d.getTime() + 86400_000))
      days.push(fromDate(d) as string);
    const holiday = new Map(g.holidays.map((h) => [h.date as string, h]));
    const SYMBOL: Record<string, string> = {
      absent: 'V',
      leave: 'P',
      holiday: 'L',
      missing_in: 'TC',
      missing_out: 'TC',
    };
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Bảng công', { views: [{ state: 'frozen', xSplit: 4, ySplit: 4 }] });
    const dmy = (s: string) => s.split('-').reverse().join('/');
    ws.getCell('A1').value = `Bảng chấm công ${dmy(q.from)} – ${dmy(q.to)}`;
    ws.getCell('A1').font = { bold: true, size: 14 };
    ws.getCell('A2').value =
      `Xuất lúc ${this.clock.now().toISOString().replace('T', ' ').slice(0, 16)} UTC. Ô số là số công; V = vắng, P = nghỉ phép, L = lễ, TC = thiếu chấm; công của ca chưa khóa có thể còn thay đổi.`;
    ws.getCell('A2').font = { italic: true, color: { argb: 'FF666666' } };
    const dow = ws.getRow(3);
    const head = ws.getRow(4);
    const fixed = ['STT', 'Mã NV', 'Họ tên', 'Đơn vị'];
    fixed.forEach((t, i) => (head.getCell(i + 1).value = t));
    days.forEach((d, i) => {
      const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
      const c3 = dow.getCell(5 + i);
      c3.value = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][wd];
      c3.alignment = { horizontal: 'center' };
      const c4 = head.getCell(5 + i);
      c4.value = Number(d.slice(8));
      c4.alignment = { horizontal: 'center' };
      if (holiday.has(d)) c4.font = { bold: true, color: { argb: 'FFC0392B' } };
    });
    const tail = ['Tổng công', 'Giờ làm', 'Giờ đêm', 'Đi muộn', 'Vắng', 'Thiếu chấm', 'Chưa có công'];
    const t0 = 5 + days.length;
    tail.forEach((t, i) => (head.getCell(t0 + i).value = t));
    head.font = { bold: true };
    head.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEFEF' } };
      c.border = { bottom: { style: 'thin' } };
    });
    g.items.forEach((r, idx) => {
      const row = ws.addRow([idx + 1, r.employee.code, r.employee.fullName, r.employee.unit.name]);
      days.forEach((d, i) => {
        const cs = r.cells[d] ?? [];
        const units = Math.round(cs.reduce((n, c) => n + c.workUnits, 0) * 100) / 100;
        const c = row.getCell(5 + i);
        c.value = units > 0 ? units : (cs.map((x) => SYMBOL[x.status] ?? '').find(Boolean) ?? null);
        c.alignment = { horizontal: 'center' };
      });
      const t = r.totals;
      [
        t.workUnits,
        Math.round((t.workedMinutes / 60) * 100) / 100,
        Math.round((t.nightMinutes / 60) * 100) / 100,
        t.lateCount,
        t.absentCount,
        t.missingCount,
        t.pendingCount,
      ].forEach((v, i) => (row.getCell(t0 + i).value = v));
    });
    ws.getColumn(1).width = 6;
    ws.getColumn(2).width = 12;
    ws.getColumn(3).width = 28;
    ws.getColumn(4).width = 22;
    for (let i = 0; i < days.length; i++) ws.getColumn(5 + i).width = 5;
    for (let i = 0; i < tail.length; i++) ws.getColumn(t0 + i).width = 12;
    // Dòng tổng cuối bảng: cộng cột "Tổng công" và các cột đếm bằng công thức.
    const last = 4 + g.items.length;
    if (g.items.length) {
      const sum = ws.addRow([]);
      sum.getCell(3).value = 'Tổng cộng';
      for (let i = 0; i < tail.length; i++) {
        const col = colName(t0 + i);
        sum.getCell(t0 + i).value = { formula: `SUM(${col}5:${col}${last})` };
      }
      sum.font = { bold: true };
    }
    if (holiday.size) {
      const hs = wb.addWorksheet('Ngày lễ');
      hs.addRow(['Ngày', 'Tên', 'Hệ số']).font = { bold: true };
      for (const h of g.holidays) hs.addRow([dmy(h.date as string), h.name, h.multiplier]);
    }
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'timesheet.export',
      entity: 'timesheet',
      entityId: `${q.from}..${q.to}`,
      after: { rows: g.items.length, orgUnitId: q.orgUnitId ?? null, siteId: q.siteId ?? null },
      ip,
    });
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  /** Nhật ký vết 1 ngày công (F-55): ai chấm, lúc nào, bằng cách nào; đơn giải trình và ai duyệt sửa. */
  async trail(a: AuthContext, employeeId: string, workDate: string) {
    const now = this.clock.now();
    const scope = { ...a.scope, at: now };
    const emp = found(
      await this.db.employee.findFirst({
        where: { AND: [{ id: employeeId }, employeeWhere(scope)] },
        select: { id: true, person: { select: { fullName: true } } },
      }),
    );
    const entries = await this.db.rosterEntry.findMany({
      where: { employeeId: emp.id, workDate: toDate(workDate), site: { id: { in: [...a.scope.siteIds] } } },
      include: {
        shiftTemplate: { select: { code: true, name: true } },
        site: { select: { code: true, name: true } },
      },
    });
    const ids = entries.map((e) => e.id);
    const [events, days, requests] = await Promise.all([
      this.db.attendanceEvent.findMany({
        where: { rosterEntryId: { in: ids } },
        orderBy: { serverAt: 'asc' },
      }),
      this.db.attendanceDay.findMany({ where: { rosterEntryId: { in: ids } } }),
      this.db.correctionRequest.findMany({
        where: { employeeId: emp.id, workDate: toDate(workDate) },
        include: { actions: { orderBy: { at: 'asc' } } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const userIds = [
      ...new Set([
        ...events.map((e) => e.actorUserId),
        ...requests.flatMap((r) => [r.createdBy, ...r.actions.map((x) => x.actorUserId)]),
      ]),
    ];
    const users = await this.db.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, fullName: true },
    });
    const name = new Map(users.map((u) => [u.id, u.fullName]));
    const voided = new Set(
      events.filter((e) => e.kind === 'void' && e.voidsEventId).map((e) => e.voidsEventId),
    );
    const faceReviews = new Map(
      (await this.db.faceReview.findMany({ where: { eventId: { in: events.map((e) => e.id) } } })).map(
        (r) => [r.eventId, r.decision],
      ),
    );
    return {
      employee: { id: emp.id, fullName: emp.person.fullName },
      workDate,
      shifts: entries.map((e) => ({
        rosterEntryId: e.id,
        shift: e.shiftTemplate,
        site: e.site,
        source: e.source,
        day: days
          .filter((d) => d.rosterEntryId === e.id)
          .map((d) => ({
            status: d.status,
            inAt: d.inAt?.toISOString() ?? null,
            outAt: d.outAt?.toISOString() ?? null,
            workUnits: Number(d.workUnits),
            locked: d.lockedAt !== null,
          })),
        events: events
          .filter((x) => x.rosterEntryId === e.id)
          .map((x) => ({
            id: x.id,
            kind: x.kind,
            method: x.method,
            at: x.serverAt.toISOString(),
            actor: { id: x.actorUserId, fullName: name.get(x.actorUserId) ?? null },
            voided: voided.has(x.id),
            requestId: x.requestId,
            note: x.note,
            hasPhoto: Boolean(x.photoKey),
            flags: flagList(x.flags),
            faceScore: x.faceScore,
            faceReview: faceReviews.get(x.id) ?? null,
          })),
      })),
      requests: requests.map((r) => ({
        id: r.id,
        code: r.code,
        type: r.type,
        status: r.status,
        reason: r.reason,
        createdBy: { id: r.createdBy, fullName: name.get(r.createdBy) ?? null },
        createdAt: r.createdAt.toISOString(),
        actions: r.actions.map((x) => ({
          step: x.step,
          action: x.action,
          note: x.note,
          at: x.at.toISOString(),
          actor: { id: x.actorUserId, fullName: name.get(x.actorUserId) ?? null },
        })),
      })),
    };
  }

  // ---- Kỳ công ------------------------------------------------------------
  /** Báo hành chính, kế toán và lãnh đạo của đơn vị khi kỳ công đổi trạng thái. */
  private async notifyPeriod(
    a: AuthContext,
    event: 'period_draft_closed' | 'period_closed' | 'period_reopened',
    p: { id: string; orgUnitId: string; fromDate: Date; toDate: Date },
  ): Promise<void> {
    await notifyEvent(
      this.db,
      [
        managersOfUnit(this.db, p.orgUnitId, ['hr_branch', 'hr_head', 'accountant', 'leadership']),
        usersWithRoles(this.db, ['admin']),
      ],
      a.user.id,
      {
        event,
        refId: p.id,
        workDate: fromDate(p.fromDate) as string,
        toDate: fromDate(p.toDate) as string,
        actorName: a.user.fullName,
      },
    );
  }

  async listPeriods(a: AuthContext) {
    const rows = await this.db.timesheetPeriod.findMany({
      where: { orgUnitId: { in: [...a.scope.unitIds] } },
      orderBy: { fromDate: 'desc' },
    });
    const units = await this.db.orgUnit.findMany({
      where: { id: { in: rows.map((r) => r.orgUnitId) } },
      select: { id: true, code: true, name: true },
    });
    const byId = new Map(units.map((u) => [u.id, u]));
    return rows.map((p) => this.periodView({ ...p, orgUnit: byId.get(p.orgUnitId) }));
  }

  private periodView(p: {
    id: string;
    orgUnitId: string;
    fromDate: Date;
    toDate: Date;
    status: string;
    draftClosedAt: Date | null;
    closedAt: Date | null;
    closedBy: string | null;
    orgUnit?: { code: string; name: string };
  }) {
    return {
      id: p.id,
      orgUnit: p.orgUnit ?? { id: p.orgUnitId },
      orgUnitId: p.orgUnitId,
      fromDate: fromDate(p.fromDate),
      toDate: fromDate(p.toDate),
      status: p.status,
      draftClosedAt: p.draftClosedAt?.toISOString() ?? null,
      closedAt: p.closedAt?.toISOString() ?? null,
      closedBy: p.closedBy,
    };
  }

  async createPeriod(
    a: AuthContext,
    input: { orgUnitId: string; fromDate: string; toDate: string },
    ip?: string,
  ) {
    if (!a.scope.unitIds.has(input.orgUnitId)) throw new ForbiddenException('Đơn vị ngoài phạm vi quản lý');
    if (input.toDate < input.fromDate) throw new BadRequestException('Ngày kết thúc trước ngày bắt đầu');
    const overlap = await this.db.timesheetPeriod.findFirst({
      where: {
        orgUnitId: input.orgUnitId,
        fromDate: { lte: toDate(input.toDate) },
        toDate: { gte: toDate(input.fromDate) },
      },
    });
    if (overlap) throw new ConflictException('Trùng khoảng ngày với một kỳ công khác của đơn vị');
    const row = await this.db.timesheetPeriod.create({
      data: { orgUnitId: input.orgUnitId, fromDate: toDate(input.fromDate), toDate: toDate(input.toDate) },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'period.create',
      entity: 'timesheet_period',
      entityId: row.id,
      after: input,
      ip,
    });
    return this.periodView(row);
  }

  private async scopedPeriod(a: AuthContext, id: string) {
    return found(
      await this.db.timesheetPeriod.findFirst({ where: { id, orgUnitId: { in: [...a.scope.unitIds] } } }),
    );
  }

  /** Số ca trong kỳ chưa khóa và số đơn đang chờ: điều kiện để chốt. */
  private async blockers(p: { orgUnitId: string; fromDate: Date; toDate: Date }) {
    const units = await this.subtree(p.orgUnitId);
    const range = { gte: p.fromDate, lte: p.toDate };
    const [unlocked, unmaterialized, pendingRequests] = await Promise.all([
      this.db.attendanceDay.count({
        where: { workDate: range, lockedAt: null, employee: { orgUnitId: { in: units } } },
      }),
      this.db.rosterEntry.count({
        where: {
          workDate: range,
          status: 'planned',
          days: { none: {} },
          employee: { orgUnitId: { in: units } },
        },
      }),
      this.db.correctionRequest.count({
        where: { workDate: range, status: 'pending', employee: { orgUnitId: { in: units } } },
      }),
    ]);
    return { unlockedDays: unlocked + unmaterialized, pendingRequests };
  }

  async blockersOf(a: AuthContext, id: string) {
    return this.blockers(await this.scopedPeriod(a, id));
  }

  /** Chốt nháp: mọi ca của kỳ phải đã khóa. Hành chính rà soát tiếp; đơn giải trình vẫn nộp/duyệt được. */
  async draftClose(a: AuthContext, id: string, ip?: string) {
    const p = await this.scopedPeriod(a, id);
    if (p.status !== 'open') throw new ConflictException('Kỳ không ở trạng thái mở');
    const b = await this.blockers(p);
    if (b.unlockedDays > 0) reject('days_not_locked', `Còn ${b.unlockedDays} ca chưa khóa trong kỳ`, 409);
    const row = await this.db.timesheetPeriod.update({
      where: { id },
      data: { status: 'draft_closed', draftClosedAt: this.clock.now() },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'period.draft_close',
      entity: 'timesheet_period',
      entityId: id,
      before: { status: 'open' },
      after: { status: 'draft_closed' },
      ip,
    });
    await this.notifyPeriod(a, 'period_draft_closed', row);
    return this.periodView(row);
  }

  async reopen(a: AuthContext, id: string, ip?: string) {
    const p = await this.scopedPeriod(a, id);
    if (p.status !== 'draft_closed')
      throw new ConflictException('Chỉ mở lại được kỳ đang chốt nháp; kỳ đã chốt chính thức không mở lại');
    await this.book.assertEditable('attendance', p.fromDate, p.toDate, a.user.id);
    const row = await this.db.timesheetPeriod.update({
      where: { id },
      data: { status: 'open', draftClosedAt: null },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'period.reopen',
      entity: 'timesheet_period',
      entityId: id,
      before: { status: 'draft_closed' },
      after: { status: 'open' },
      ip,
    });
    await this.notifyPeriod(a, 'period_reopened', row);
    return this.periodView(row);
  }

  /** Chốt chính thức: không còn ca chưa khóa, không còn đơn chờ; gắn công ngày vào kỳ. Sau đó chỉ sửa ở kỳ sau. */
  async close(a: AuthContext, id: string, ip?: string) {
    const p = await this.scopedPeriod(a, id);
    if (p.status !== 'draft_closed') throw new ConflictException('Phải chốt nháp trước khi chốt chính thức');
    const b = await this.blockers(p);
    if (b.unlockedDays > 0) reject('days_not_locked', `Còn ${b.unlockedDays} ca chưa khóa trong kỳ`, 409);
    if (b.pendingRequests > 0)
      reject('pending_requests', `Còn ${b.pendingRequests} đơn giải trình chờ duyệt trong kỳ`, 409);
    const units = await this.subtree(p.orgUnitId);
    const now = this.clock.now();
    const row = await this.db.$transaction(async (tx) => {
      await tx.attendanceDay.updateMany({
        where: {
          workDate: { gte: p.fromDate, lte: p.toDate },
          employee: { orgUnitId: { in: units } },
          periodId: null,
        },
        data: { periodId: id },
      });
      return tx.timesheetPeriod.update({
        where: { id },
        data: { status: 'closed', closedAt: now, closedBy: a.user.id },
      });
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'period.close',
      entity: 'timesheet_period',
      entityId: id,
      before: { status: 'draft_closed' },
      after: { status: 'closed' },
      ip,
    });
    await this.notifyPeriod(a, 'period_closed', row);
    return this.periodView(row);
  }
}

const maskCode = (code: string): string =>
  /^\d{9,12}$/.test(code) ? `${'•'.repeat(code.length - 4)}${code.slice(-4)}` : code;

const ABSENCE_SYMBOL: Record<string, string> = { leave: 'P', sick: 'O', unpaid: 'KL', training: 'DT' };

/** Ký hiệu công của một ca; thứ tự ưu tiên: L > nghỉ có lý do > GT > MC/VC > BS > TC > X. */
function symbolOf(i: {
  date: string;
  holiday: boolean;
  absence: string | null;
  status: string;
  pendingRequest: boolean;
  adjusted: boolean;
  extra: boolean;
}): string | null {
  if (i.holiday && i.status !== 'ok' && i.status !== 'late') return 'L';
  if (i.absence && ABSENCE_SYMBOL[i.absence]) return ABSENCE_SYMBOL[i.absence] as string;
  if (i.pendingRequest) return 'GT';
  if (i.status === 'missing_in' || i.status === 'missing_out') return 'MC';
  if (i.status === 'absent') return 'VC';
  if (i.status === 'pending') return null;
  if (i.adjusted) return 'BS';
  if (i.extra) return 'TC';
  return 'X';
}
