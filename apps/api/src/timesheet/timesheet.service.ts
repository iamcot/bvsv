import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { reject } from '../attendance/attendance.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere } from '../scope/scope-where.js';

const MAX_RANGE_DAYS = 62;
const dayDiff = (a: string, b: string): number =>
  Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86400_000);

export interface GridQuery {
  from: string;
  to: string;
  orgUnitId?: string;
  siteId?: string;
  q?: string;
  page: number;
  pageSize: number;
}

@Injectable()
export class TimesheetService {
  constructor(
    private readonly audit: AuditService,
    private readonly clock: Clock,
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
        visible,
        q.siteId ? { siteId: q.siteId } : {},
        units ? { employee: { orgUnitId: { in: units } } } : {},
        q.q ? { employee: { person: { fullName: { contains: q.q } } } } : {},
      ],
    };
    const rosterWhere = {
      AND: [
        { workDate: range, status: 'planned' as const, days: { none: {} } },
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
      (r.cells[fromDate(d.workDate) as string] ??= []).push({
        shift: d.shiftTemplate.code,
        status: d.status,
        workUnits: Number(d.workUnits),
        workedMinutes: d.workedMinutes,
        nightMinutes: d.nightMinutes,
        lateMinutes: d.lateMinutes,
        earlyMinutes: d.earlyMinutes,
        locked: d.lockedAt !== null,
        siteId: d.siteId,
      });
    }
    for (const p of pending) {
      const r = row(p.employee);
      (r.cells[fromDate(p.workDate) as string] ??= []).push({
        shift: p.shiftTemplate.code,
        status: 'pending',
        workUnits: 0,
        workedMinutes: 0,
        nightMinutes: 0,
        lateMinutes: 0,
        earlyMinutes: 0,
        locked: false,
        siteId: p.siteId,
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
            flags: x.flags,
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
    return this.periodView(row);
  }

  async reopen(a: AuthContext, id: string, ip?: string) {
    const p = await this.scopedPeriod(a, id);
    if (p.status !== 'draft_closed')
      throw new ConflictException('Chỉ mở lại được kỳ đang chốt nháp; kỳ đã chốt chính thức không mở lại');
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
    return this.periodView(row);
  }
}

const maskCode = (code: string): string =>
  /^\d{9,12}$/.test(code) ? `${'•'.repeat(code.length - 4)}${code.slice(-4)}` : code;
