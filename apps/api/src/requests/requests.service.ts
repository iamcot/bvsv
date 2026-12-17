import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { loadRules, notify, recipientsOf, recomputeDay, toTimes, ymd, type Tx } from '@bvsv/core';
import { hasPermission, shiftOccurrence, workDateOf } from '@bvsv/shared';
import { BookLockService } from '../book-lock/book-lock.service.js';
import { AuditService } from '../audit/audit.service.js';
import { reject } from '../attendance/attendance.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, paged, skipTake, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere } from '../scope/scope-where.js';
import { canApproveStep, daysBetween, DEFAULT_STEPS, resolveSteps, type FlowStep } from './flow.js';
import { applyLeave, applySwap, leaveProblem, type Outcome } from './schedule.js';

const SCHEDULE_TYPES = new Set(['leave', 'swap']);

export type RequestType =
  'forgot_in' | 'forgot_out' | 'wrong_person' | 'dispatch' | 'other' | 'leave' | 'swap';

export interface Proposed {
  inAt?: string;
  outAt?: string;
  /** wrong_person: lượt chấm bị chấm nhầm cần hủy. */
  voidEventId?: string;
  /** dispatch: người làm ở mục tiêu khác mà chưa có lệnh. */
  siteId?: string;
  shiftTemplateId?: string;
  postId?: string;
  /** swap: người trực thay; backRosterEntryId = ca của người đó mà nhân viên trực bù (đổi qua lại). */
  toEmployeeId?: string;
  backRosterEntryId?: string;
  /** leave: paid (P, mặc định) | sick (O) | unpaid (KL) | training (DT). */
  leaveKind?: 'paid' | 'sick' | 'unpaid' | 'training';
}

export interface CreateRequest {
  employeeId: string;
  workDate: string;
  /** leave: ngày cuối (mặc định = workDate). */
  toDate?: string;
  rosterEntryId?: string;
  type: RequestType;
  proposed: Proposed;
  reason: string;
  attachments?: string[];
}

const SLACK_MS = 6 * 3600_000;

@Injectable()
export class RequestsService {
  constructor(
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly book: BookLockService,
  ) {}
  private get db() {
    return getPrisma();
  }

  private async parentMap(): Promise<Map<string, string | null>> {
    const units = await this.db.orgUnit.findMany({ select: { id: true, parentId: true } });
    return new Map(units.map((u) => [u.id, u.parentId]));
  }

  private async flowFor(type: RequestType) {
    const flows = await this.db.approvalFlow.findMany({ orderBy: { id: 'asc' } });
    const match = flows.find((f) => {
      const types = (f.conditions as { types?: string[] }).types;
      return !types || types.length === 0 || types.includes(type);
    });
    if (match) return match;
    return this.db.approvalFlow.create({
      data: { name: 'Mặc định', conditions: {}, steps: DEFAULT_STEPS as never },
    });
  }

  private async codeFor(now: Date): Promise<string> {
    const prefix = `GT${workDateOf(now).slice(2, 4)}${workDateOf(now).slice(5, 7)}`;
    for (let i = 0; i < 5; i++) {
      const code = `${prefix}-${randomBytes(4).toString('base64url').replace(/[-_]/g, 'X').slice(0, 6).toUpperCase()}`;
      if (!(await this.db.correctionRequest.findUnique({ where: { code }, select: { id: true } })))
        return code;
    }
    throw new ConflictException('Không sinh được mã đơn, thử lại');
  }

  private stepsOf(r: { flow: { steps: unknown } | null; createdAt: Date; workDate: Date }): FlowStep[] {
    const base = (r.flow?.steps as FlowStep[] | undefined) ?? DEFAULT_STEPS;
    return resolveSteps(base, daysBetween(ymd(r.workDate), workDateOf(r.createdAt)));
  }

  private view(
    r: {
      id: string;
      code: string;
      employeeId: string;
      workDate: Date;
      toDate?: Date | null;
      outcome?: unknown;
      rosterEntryId: string | null;
      type: string;
      proposed: unknown;
      reason: string;
      attachments: unknown;
      status: string;
      currentStep: number;
      createdBy: string;
      createdAt: Date;
      flow: { steps: unknown } | null;
    },
    extra: Record<string, unknown> = {},
  ) {
    const steps = this.stepsOf(r);
    return {
      id: r.id,
      code: r.code,
      employeeId: r.employeeId,
      workDate: fromDate(r.workDate),
      toDate: r.toDate ? fromDate(r.toDate) : null,
      rosterEntryId: r.rosterEntryId,
      outcome: r.outcome ?? null,
      type: r.type,
      proposed: r.proposed,
      reason: r.reason,
      attachments: r.attachments ?? [],
      status: r.status,
      currentStep: r.currentStep,
      steps: steps.map((s) => s.role),
      awaitingRole: r.status === 'pending' ? (steps[r.currentStep]?.role ?? null) : null,
      createdBy: r.createdBy,
      createdAt: r.createdAt.toISOString(),
      ...extra,
    };
  }

  async create(a: AuthContext, input: CreateRequest, ip?: string) {
    const now = this.clock.now();
    const emp = await this.visibleEmployee(a, input.employeeId, now);
    if (!emp) reject('employee_not_found', 'Không tìm thấy nhân viên trong phạm vi của bạn', 404);
    if (SCHEDULE_TYPES.has(input.type)) return this.createSchedule(a, input, emp, now, ip);

    const today = workDateOf(now);
    if (input.workDate > today) reject('future_date', 'Không lập đơn cho ngày chưa tới');
    const age = daysBetween(input.workDate, today);
    const { requestMaxAgeDays: maxAge } = await loadRules(this.db);
    if (age > maxAge) reject('too_old', `Chỉ lập đơn trong ${maxAge} ngày sau ngày công`);
    if (input.reason.trim().length < 5) reject('reason_required', 'Bắt buộc ghi lý do (tối thiểu 5 ký tự)');
    await this.book.assertEditable('attendance', input.workDate, null, a.user.id);

    const p = input.proposed;
    let entry: {
      id: string;
      siteId: string;
      workDate: Date;
      shiftTemplateId: string;
      shiftTemplate: Parameters<typeof toTimes>[0];
    };
    if (input.type === 'dispatch') {
      if (!p.siteId || !p.shiftTemplateId) reject('proposed_invalid', 'Đơn điều động cần mục tiêu và ca');
      if (!a.scope.siteIds.has(p.siteId)) reject('site_out_of_scope', 'Mục tiêu ngoài phạm vi của bạn', 403);
      if (!p.inAt && !p.outAt) reject('proposed_invalid', 'Cần giờ vào hoặc giờ ra');
      const tpl = found(
        await this.db.shiftTemplate.findUnique({ where: { id: p.shiftTemplateId } }),
        'Mẫu ca không tồn tại',
      );
      entry = {
        id: '',
        siteId: p.siteId,
        workDate: toDate(input.workDate),
        shiftTemplateId: tpl.id,
        shiftTemplate: tpl,
      };
    } else {
      const e = await this.db.rosterEntry.findFirst({
        where: input.rosterEntryId
          ? { id: input.rosterEntryId, employeeId: emp.id, workDate: toDate(input.workDate) }
          : { employeeId: emp.id, workDate: toDate(input.workDate), status: 'planned' },
        include: { shiftTemplate: true },
      });
      if (!e) reject('no_roster', 'Nhân viên không có ca trong ngày này');
      entry = e;
      if (input.type === 'forgot_in' && !p.inAt) reject('proposed_invalid', 'Cần giờ vào đề xuất');
      if (input.type === 'forgot_out' && !p.outAt) reject('proposed_invalid', 'Cần giờ ra đề xuất');
      if (input.type === 'other' && !p.inAt && !p.outAt && !p.voidEventId)
        reject('proposed_invalid', 'Cần đề xuất giờ vào/ra');
      if (input.type === 'wrong_person') {
        if (!p.voidEventId) reject('proposed_invalid', 'Cần lượt chấm bị chấm nhầm');
        const ev = await this.db.attendanceEvent.findFirst({
          where: { id: p.voidEventId, employeeId: emp.id, kind: { in: ['in', 'out'] } },
        });
        if (!ev) reject('proposed_invalid', 'Lượt chấm không thuộc nhân viên này');
      }
    }

    if (p.inAt || p.outAt) {
      const occ = shiftOccurrence(input.workDate, toTimes(entry.shiftTemplate));
      const inAt = p.inAt ? new Date(p.inAt) : null;
      const outAt = p.outAt ? new Date(p.outAt) : null;
      for (const t of [inAt, outAt]) {
        if (
          t &&
          (Number.isNaN(t.getTime()) ||
            t.getTime() < occ.startAt.getTime() - SLACK_MS ||
            t.getTime() > occ.endAt.getTime() + SLACK_MS)
        ) {
          reject('proposed_out_of_range', 'Giờ đề xuất quá xa giờ ca');
        }
      }
      if (inAt && outAt && inAt >= outAt) reject('proposed_invalid', 'Giờ vào phải trước giờ ra');
    }

    // Kỳ đã chốt chính thức: không sửa công của kỳ đó nữa (điều chỉnh sang kỳ sau).
    const day = await this.db.attendanceDay.findFirst({
      where: { employeeId: emp.id, workDate: toDate(input.workDate), shiftTemplateId: entry.shiftTemplateId },
      include: { period: { select: { status: true } } },
    });
    if (day?.period?.status === 'closed')
      reject('period_closed', 'Kỳ công đã chốt chính thức, điều chỉnh sang kỳ sau', 409);

    const dupe = await this.db.correctionRequest.findFirst({
      where: { employeeId: emp.id, workDate: toDate(input.workDate), type: input.type, status: 'pending' },
      select: { code: true },
    });
    if (dupe) reject('duplicate', `Đã có đơn ${dupe.code} cùng loại đang chờ duyệt`, 409);

    const flow = await this.flowFor(input.type);
    const row = await this.db.correctionRequest.create({
      data: {
        code: await this.codeFor(now),
        employeeId: emp.id,
        workDate: toDate(input.workDate),
        rosterEntryId: entry.id || null,
        type: input.type,
        proposed: p as never,
        reason: input.reason.trim(),
        attachments: (input.attachments ?? []) as never,
        status: 'pending',
        currentStep: 0,
        flowId: flow.id,
        createdBy: a.user.id,
        createdAt: now,
      },
      include: { flow: true },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'request.create',
      entity: 'correction_request',
      entityId: row.id,
      after: { code: row.code, type: row.type, employeeId: emp.id, workDate: input.workDate, proposed: p },
      ip,
    });
    await this.notifyApprovers(row, emp.orgUnitId, a.user.id);
    return this.view(row);
  }

  /** Nhân viên trong phạm vi, hoặc chính người lập (cán bộ chỉ huy tự xin nghỉ/đổi ca cho mình). */
  private async visibleEmployee(a: AuthContext, employeeId: string, now: Date) {
    const self = await this.db.user.findUnique({ where: { id: a.user.id }, select: { employeeId: true } });
    return this.db.employee.findFirst({
      where: {
        AND: [
          { id: employeeId },
          self?.employeeId === employeeId ? {} : employeeWhere({ ...a.scope, at: now }),
        ],
      },
      select: { id: true, orgUnitId: true, status: true, person: { select: { fullName: true } } },
    });
  }

  /**
   * Đơn nghỉ phép / đổi ca: lập trước cho ngày hôm nay trở đi, đi cùng luồng duyệt nhiều bước với đơn giải trình.
   * Duyệt bước cuối thì lịch ca tự cập nhật (xem schedule.ts).
   */
  private async createSchedule(
    a: AuthContext,
    input: CreateRequest,
    emp: { id: string; orgUnitId: string },
    now: Date,
    ip?: string,
  ) {
    const today = workDateOf(now);
    if (input.reason.trim().length < 5) reject('reason_required', 'Bắt buộc ghi lý do (tối thiểu 5 ký tự)');
    const p: Proposed = {};
    let toDateStr = input.workDate;
    let rosterEntryId: string | null = null;
    if (input.type === 'leave') {
      toDateStr = input.toDate ?? input.workDate;
      const problem = leaveProblem(input.workDate, toDateStr, today);
      if (problem) reject('leave_invalid', problem);
      if (input.proposed.leaveKind) p.leaveKind = input.proposed.leaveKind;
      const dupe = await this.db.correctionRequest.findFirst({
        where: {
          employeeId: emp.id,
          type: 'leave',
          status: { in: ['pending', 'approved'] },
          workDate: { lte: toDate(toDateStr) },
          toDate: { gte: toDate(input.workDate) },
        },
        select: { code: true },
      });
      if (dupe) reject('duplicate', `Đã có đơn nghỉ ${dupe.code} trùng ngày`, 409);
    } else {
      const toId = input.proposed.toEmployeeId;
      if (!input.rosterEntryId || !toId)
        reject('proposed_invalid', 'Đơn đổi ca cần ca cần đổi và người trực thay');
      if (toId === emp.id) reject('same_employee', 'Chọn một người khác để trực thay');
      const entry = await this.db.rosterEntry.findFirst({
        where: { id: input.rosterEntryId, employeeId: emp.id },
        include: { shiftTemplate: true },
      });
      if (!entry || entry.status !== 'planned' || entry.absence)
        reject('no_roster', 'Ca cần đổi không còn trong lịch hoặc đã báo nghỉ/đổi');
      if (fromDate(entry.workDate) !== input.workDate) reject('proposed_invalid', 'Ngày không khớp với ca');
      if (input.workDate < today) reject('past_shift', 'Không đổi ca của ngày đã qua');
      if (now > shiftOccurrence(input.workDate, toTimes(entry.shiftTemplate)).lockAt)
        reject('locked', 'Ca đã khóa công');
      const to = await this.visibleEmployee(a, toId, now);
      if (!to) reject('employee_not_found', 'Không tìm thấy người trực thay trong phạm vi của bạn', 404);
      if (to.status !== 'active')
        reject('employee_inactive', 'Người trực thay không ở trạng thái đang làm việc');
      const clash = await this.db.rosterEntry.findFirst({
        where: {
          employeeId: to.id,
          workDate: entry.workDate,
          shiftTemplateId: entry.shiftTemplateId,
          status: 'planned',
        },
      });
      if (clash) reject('already_rostered', `${to.person.fullName} đã có lịch ca này`, 409);
      p.toEmployeeId = to.id;
      if (input.proposed.backRosterEntryId) {
        const back = await this.db.rosterEntry.findFirst({
          where: {
            id: input.proposed.backRosterEntryId,
            employeeId: to.id,
            status: 'planned',
            absence: null,
          },
        });
        if (!back) reject('no_roster', 'Ca đổi lại không thuộc người trực thay hoặc không còn trong lịch');
        if ((fromDate(back.workDate) as string) < today)
          reject('past_shift', 'Không đổi lại ca của ngày đã qua');
        if (back.id === entry.id) reject('proposed_invalid', 'Ca đổi lại trùng ca cần đổi');
        p.backRosterEntryId = back.id;
      }
      rosterEntryId = entry.id;
      const dupe = await this.db.correctionRequest.findFirst({
        where: { rosterEntryId: entry.id, type: 'swap', status: 'pending' },
        select: { code: true },
      });
      if (dupe) reject('duplicate', `Đã có đơn đổi ca ${dupe.code} đang chờ duyệt`, 409);
    }

    const flow = await this.flowFor(input.type);
    const row = await this.db.correctionRequest.create({
      data: {
        code: await this.codeFor(now),
        employeeId: emp.id,
        workDate: toDate(input.workDate),
        toDate: input.type === 'leave' ? toDate(toDateStr) : null,
        rosterEntryId,
        type: input.type,
        proposed: p as never,
        reason: input.reason.trim(),
        attachments: (input.attachments ?? []) as never,
        status: 'pending',
        currentStep: 0,
        flowId: flow.id,
        createdBy: a.user.id,
        createdAt: now,
      },
      include: { flow: true },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'request.create',
      entity: 'correction_request',
      entityId: row.id,
      after: {
        code: row.code,
        type: row.type,
        employeeId: emp.id,
        workDate: input.workDate,
        toDate: toDateStr,
        proposed: p,
      },
      ip,
    });
    await this.notifyApprovers(row, emp.orgUnitId, a.user.id);
    return this.view(row);
  }

  /** Thông tin hiển thị của đơn nghỉ/đổi ca: ca cần đổi, người trực thay, ca đổi lại. */
  private async scheduleInfo(
    rows: { id: string; type: string; rosterEntryId: string | null; proposed: unknown }[],
  ): Promise<Map<string, Record<string, unknown>>> {
    const out = new Map<string, Record<string, unknown>>();
    const swaps = rows.filter((r) => r.type === 'swap');
    if (!swaps.length) return out;
    const entryIds = swaps
      .flatMap((r) => [r.rosterEntryId, (r.proposed as Proposed).backRosterEntryId])
      .filter((x): x is string => Boolean(x));
    const empIds = swaps
      .map((r) => (r.proposed as Proposed).toEmployeeId)
      .filter((x): x is string => Boolean(x));
    const [entries, emps] = await Promise.all([
      this.db.rosterEntry.findMany({
        where: { id: { in: entryIds } },
        select: {
          id: true,
          workDate: true,
          site: { select: { id: true, name: true } },
          shiftTemplate: { select: { id: true, name: true, startTime: true, endTime: true } },
        },
      }),
      this.db.employee.findMany({
        where: { id: { in: empIds } },
        select: { id: true, person: { select: { fullName: true } } },
      }),
    ]);
    const e = new Map(
      entries.map((x) => [
        x.id,
        { id: x.id, workDate: fromDate(x.workDate), site: x.site, shift: x.shiftTemplate },
      ]),
    );
    const m = new Map(emps.map((x) => [x.id, { id: x.id, fullName: x.person.fullName }]));
    for (const r of swaps) {
      const p = r.proposed as Proposed;
      out.set(r.id, {
        swap: {
          entry: r.rosterEntryId ? (e.get(r.rosterEntryId) ?? null) : null,
          toEmployee: p.toEmployeeId ? (m.get(p.toEmployeeId) ?? null) : null,
          back: p.backRosterEntryId ? (e.get(p.backRosterEntryId) ?? null) : null,
        },
      });
    }
    return out;
  }

  private assertCanView(a: AuthContext): void {
    if (
      !hasPermission(a.permissions, 'requests.write') &&
      !hasPermission(a.permissions, 'requests.approve')
    ) {
      throw new ForbiddenException('Không đủ quyền');
    }
  }

  async list(
    a: AuthContext,
    q: { page: number; pageSize: number; status?: string; view?: 'mine' | 'to_approve' | 'all' },
  ) {
    this.assertCanView(a);
    const now = this.clock.now();
    const scope = { ...a.scope, at: now };
    const visible = { OR: [{ createdBy: a.user.id }, { employee: employeeWhere(scope) }] };
    const where = {
      AND: [
        visible,
        q.status ? { status: q.status as never } : {},
        q.view === 'mine' ? { createdBy: a.user.id } : {},
        q.view === 'to_approve' ? { status: 'pending' as const } : {},
      ],
    };
    const include = {
      flow: true,
      employee: { select: { orgUnitId: true, person: { select: { fullName: true } } } },
    };
    if (q.view !== 'to_approve') {
      const [rows, total] = await Promise.all([
        this.db.correctionRequest.findMany({
          where,
          include,
          orderBy: { createdAt: 'desc' },
          ...skipTake(q),
        }),
        this.db.correctionRequest.count({ where }),
      ]);
      const info = await this.scheduleInfo(rows);
      return paged(
        rows.map((r) =>
          this.view(r, {
            employee: { id: r.employeeId, fullName: r.employee.person.fullName },
            ...info.get(r.id),
          }),
        ),
        total,
        q,
      );
    }
    // "Chờ tôi duyệt": lọc theo vai trò + đơn vị ở bộ nhớ (số đơn đang chờ nhỏ).
    const [rows, roles, parent] = await Promise.all([
      this.db.correctionRequest.findMany({ where, include, orderBy: { createdAt: 'asc' }, take: 500 }),
      this.userRoles(a.user.id),
      this.parentMap(),
    ]);
    const mine = rows.filter((r) => {
      const step = this.stepsOf(r)[r.currentStep];
      return step && r.createdBy !== a.user.id && canApproveStep(roles, step, r.employee.orgUnitId, parent);
    });
    const slice = mine.slice(skipTake(q).skip, skipTake(q).skip + q.pageSize);
    const info = await this.scheduleInfo(slice);
    return paged(
      slice.map((r) =>
        this.view(r, {
          employee: { id: r.employeeId, fullName: r.employee.person.fullName },
          ...info.get(r.id),
        }),
      ),
      mine.length,
      q,
    );
  }

  private async userRoles(userId: string) {
    const rows = await this.db.userRole.findMany({
      where: { userId },
      include: { role: { select: { code: true } } },
    });
    return rows.map((r) => ({ code: r.role.code, orgUnitId: r.orgUnitId }));
  }

  /** Chi tiết + nhật ký vết của đơn (ai lập, ai duyệt bước nào, lúc nào) + các sự kiện điều chỉnh đã sinh. */
  async get(a: AuthContext, id: string) {
    this.assertCanView(a);
    const scope = { ...a.scope, at: this.clock.now() };
    const r = found(
      await this.db.correctionRequest.findFirst({
        where: { AND: [{ id }, { OR: [{ createdBy: a.user.id }, { employee: employeeWhere(scope) }] }] },
        include: {
          flow: true,
          actions: { orderBy: { at: 'asc' } },
          events: { orderBy: { serverAt: 'asc' } },
          employee: { select: { person: { select: { fullName: true } } } },
        },
      }),
    );
    const info = await this.scheduleInfo([r]);
    return this.view(r, {
      employee: { id: r.employeeId, fullName: r.employee.person.fullName },
      ...info.get(r.id),
      actions: r.actions.map((x) => ({
        step: x.step,
        action: x.action,
        actorUserId: x.actorUserId,
        note: x.note,
        at: x.at.toISOString(),
      })),
      adjustments: r.events.map((e) => ({
        id: e.id,
        kind: e.kind,
        at: e.serverAt.toISOString(),
        actorUserId: e.actorUserId,
      })),
    });
  }

  async cancel(a: AuthContext, id: string, ip?: string) {
    const r = found(await this.db.correctionRequest.findFirst({ where: { id, createdBy: a.user.id } }));
    if (r.status !== 'pending') throw new ConflictException('Chỉ hủy được đơn đang chờ duyệt');
    const n = await this.db.correctionRequest.updateMany({
      where: { id, status: 'pending' },
      data: { status: 'cancelled' },
    });
    if (n.count !== 1) throw new ConflictException('Đơn vừa được xử lý');
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'request.cancel',
      entity: 'correction_request',
      entityId: id,
      ip,
    });
    return { id, status: 'cancelled' };
  }

  async decide(
    a: AuthContext,
    id: string,
    decision: 'approve' | 'reject',
    note: string | undefined,
    ip?: string,
  ) {
    const now = this.clock.now();
    if (decision === 'reject' && (note ?? '').trim().length < 5)
      reject('note_required', 'Từ chối bắt buộc ghi lý do (tối thiểu 5 ký tự)');
    const roles = await this.userRoles(a.user.id);
    const parent = await this.parentMap();

    const result = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM correction_requests WHERE id = ${id} FOR UPDATE`;
      const r = found(
        await tx.correctionRequest.findUnique({
          where: { id },
          include: { flow: true, employee: { select: { orgUnitId: true } } },
        }),
      );
      if (r.status !== 'pending') throw new ConflictException('Đơn không còn chờ duyệt');
      if (r.createdBy === a.user.id)
        throw new ForbiddenException('Người lập đơn không tự duyệt đơn của mình');
      const steps = this.stepsOf(r);
      const step = steps[r.currentStep];
      if (!step || !canApproveStep(roles, step, r.employee.orgUnitId, parent))
        throw new ForbiddenException('Bạn không phải người duyệt ở bước hiện tại');

      await tx.approvalAction.create({
        data: {
          requestId: id,
          step: r.currentStep,
          actorUserId: a.user.id,
          action: decision,
          note: note?.trim() ?? null,
        },
      });
      if (decision === 'reject') {
        await tx.correctionRequest.update({ where: { id }, data: { status: 'rejected' } });
        return { status: 'rejected' as const, r, outcome: undefined as Outcome | undefined };
      }
      if (r.currentStep + 1 < steps.length) {
        await tx.correctionRequest.update({ where: { id }, data: { currentStep: r.currentStep + 1 } });
        return {
          status: 'pending' as const,
          r,
          nextRole: steps[r.currentStep + 1]?.role,
          outcome: undefined as Outcome | undefined,
        };
      }
      if (r.type === 'leave' || r.type === 'swap') {
        const outcome =
          r.type === 'leave'
            ? await applyLeave(tx, r, a.user.id, now)
            : await applySwap(tx, r, a.user.id, now);
        await tx.correctionRequest.update({
          where: { id },
          data: { status: 'approved', outcome: outcome as never },
        });
        return { status: 'approved' as const, r, outcome };
      }
      await this.book.assertEditable('attendance', r.workDate, null, [r.createdBy, a.user.id]);
      await this.applyAdjustments(tx, r, a.user.id, now);
      await tx.correctionRequest.update({ where: { id }, data: { status: 'approved' } });
      return { status: 'approved' as const, r, outcome: undefined as Outcome | undefined };
    });

    await this.audit.append({
      actorUserId: a.user.id,
      action: `request.${decision}`,
      entity: 'correction_request',
      entityId: id,
      before: { status: 'pending', step: result.r.currentStep },
      after: { status: result.status, note: note?.trim() ?? null },
      ip,
    });
    if (result.status !== 'pending') {
      await notify(this.db, [result.r.createdBy], {
        kind: 'request_decided',
        requestId: id,
        code: result.r.code,
        status: result.status,
        requestType: result.r.type,
        employeeId: result.r.employeeId,
        workDate: ymd(result.r.workDate),
        ...(result.r.toDate ? { toDate: ymd(result.r.toDate) } : {}),
      }).catch(() => null);
      if (result.outcome) await this.notifyRosterChange(result.r, result.outcome, a.user.id);
    } else {
      await this.notifyApprovers(
        { ...result.r, currentStep: result.r.currentStep + 1 },
        result.r.employee.orgUnitId,
        a.user.id,
      );
    }
    return this.get(a, id);
  }

  /**
   * Báo người duyệt bước hiện tại của đơn: người có đúng vai trò của bước tại đơn vị của nhân viên hoặc đơn vị cấp trên.
   * Không có ai đúng vai trò thì báo quản trị hệ thống ở các đơn vị đó. Không báo người lập. Không ném lỗi.
   */
  private async notifyApprovers(
    r: {
      id: string;
      code: string;
      type: string;
      employeeId: string;
      workDate: Date;
      createdAt: Date;
      toDate?: Date | null;
      currentStep: number;
      createdBy: string;
      flow: { steps: unknown } | null;
    },
    employeeUnitId: string,
    actorId: string,
  ): Promise<void> {
    try {
      const step = this.stepsOf(r)[r.currentStep];
      if (!step) return;
      const parent = await this.parentMap();
      const ancestors: string[] = [];
      for (let u: string | null | undefined = employeeUnitId; u && !ancestors.includes(u); u = parent.get(u))
        ancestors.push(u);
      const find = (codes: string[]) =>
        this.db.userRole.findMany({
          where: { orgUnitId: { in: ancestors }, role: { code: { in: codes } }, user: { status: 'active' } },
          select: { userId: true },
        });
      let rows = await find([step.role]);
      if (!rows.length) rows = await find(['admin']);
      const to = rows.map((x) => x.userId).filter((u) => u !== r.createdBy && u !== actorId);
      await notify(this.db, to, {
        kind: 'request_pending',
        requestId: r.id,
        code: r.code,
        requestType: r.type,
        employeeId: r.employeeId,
        workDate: ymd(r.workDate),
        ...(r.toDate ? { toDate: ymd(r.toDate) } : {}),
      });
    } catch {
      /* best effort */
    }
  }

  /**
   * Đơn nghỉ/đổi ca đã duyệt: báo cán bộ phụ trách từng mục tiêu bị ảnh hưởng (cấp 1) và hành chính chi nhánh (cấp 2),
   * cùng tài khoản của người trực thay (nếu có). Không ném lỗi.
   */
  private async notifyRosterChange(
    r: {
      id: string;
      code: string;
      type: string;
      employeeId: string;
      workDate: Date;
      toDate: Date | null;
      createdBy: string;
    },
    outcome: Outcome,
    actorId: string,
  ): Promise<void> {
    try {
      const now = this.clock.now();
      const applied = outcome.entries.filter((e) => e.result === 'applied');
      const bySite = new Map<string, typeof applied>();
      for (const e of applied) bySite.set(e.siteId, [...(bySite.get(e.siteId) ?? []), e]);
      for (const [siteId, list] of bySite) {
        const to = new Set([
          ...(await recipientsOf(this.db, siteId, 1, now)),
          ...(await recipientsOf(this.db, siteId, 2, now)),
        ]);
        if (r.type === 'swap') {
          for (const s of outcome.swaps ?? []) {
            const u = await this.db.user.findUnique({ where: { employeeId: s.to }, select: { id: true } });
            if (u) to.add(u.id);
          }
        }
        to.delete(actorId);
        const first = list[0] as (typeof list)[number];
        const swap = outcome.swaps?.find((s) => s.rosterEntryId === first.rosterEntryId);
        await notify(this.db, [...to], {
          kind: 'roster_changed',
          requestId: r.id,
          code: r.code,
          requestType: r.type,
          siteId,
          employeeId: swap?.from ?? r.employeeId,
          workDate: r.type === 'swap' ? first.workDate : ymd(r.workDate),
          ...(r.type === 'leave' && r.toDate ? { toDate: ymd(r.toDate) } : {}),
          ...(r.type === 'swap'
            ? { replacementName: swap?.toName, shiftName: first.shiftName }
            : { count: list.filter((e) => e.alertId).length }),
        });
      }
    } catch {
      /* best effort */
    }
  }

  /** Duyệt xong: sinh sự kiện điều chỉnh (không sửa lượt gốc), tính lại công ngày. Chạy trong transaction của quyết định. */
  private async applyAdjustments(
    tx: Tx,
    r: {
      id: string;
      code: string;
      employeeId: string;
      workDate: Date;
      rosterEntryId: string | null;
      type: string;
      proposed: unknown;
    },
    approverId: string,
    now: Date,
  ) {
    const p = r.proposed as Proposed;
    await tx.$queryRaw`SELECT id FROM employees WHERE id = ${r.employeeId} FOR UPDATE`;
    let entryId = r.rosterEntryId;
    if (r.type === 'dispatch') {
      const key = {
        employeeId: r.employeeId,
        workDate: r.workDate,
        shiftTemplateId: p.shiftTemplateId as string,
      };
      const existing = await tx.rosterEntry.findUnique({
        where: { employeeId_workDate_shiftTemplateId: key },
      });
      const e = existing
        ? await tx.rosterEntry.update({
            where: { id: existing.id },
            data: {
              status: 'planned',
              siteId: p.siteId as string,
              postId: p.postId ?? null,
              source: 'dispatch',
            },
          })
        : await tx.rosterEntry.create({
            data: { ...key, siteId: p.siteId as string, postId: p.postId ?? null, source: 'dispatch' },
          });
      entryId = e.id;
      await tx.correctionRequest.update({ where: { id: r.id }, data: { rosterEntryId: e.id } });
    }
    const entry = found(await tx.rosterEntry.findUnique({ where: { id: entryId ?? '' } }));
    const day = await tx.attendanceDay.findFirst({
      where: { rosterEntryId: entry.id },
      include: { period: { select: { status: true } } },
    });
    if (day?.period?.status === 'closed')
      throw new ConflictException({
        code: 'period_closed',
        message: 'Kỳ công đã chốt chính thức, điều chỉnh sang kỳ sau',
      });

    const base = {
      employeeId: r.employeeId,
      siteId: entry.siteId,
      postId: entry.postId,
      rosterEntryId: entry.id,
      method: 'adjust' as const,
      actorUserId: approverId,
      requestId: r.id,
      note: `Đơn ${r.code}`,
      flags: { list: ['adjust'] },
    };
    if (r.type === 'wrong_person' && p.voidEventId) {
      await tx.attendanceEvent.create({
        data: {
          ...base,
          kind: 'void',
          serverAt: now,
          voidsEventId: p.voidEventId,
          idempotencyKey: `req:${r.id}:void`,
        },
      });
    }
    if (p.inAt)
      await tx.attendanceEvent.create({
        data: { ...base, kind: 'adjust_in', serverAt: new Date(p.inAt), idempotencyKey: `req:${r.id}:in` },
      });
    if (p.outAt)
      await tx.attendanceEvent.create({
        data: { ...base, kind: 'adjust_out', serverAt: new Date(p.outAt), idempotencyKey: `req:${r.id}:out` },
      });
    await recomputeDay(tx, entry.id, now);
  }

  // ---- Luồng duyệt cấu hình được -----------------------------------------
  listFlows() {
    return this.db.approvalFlow.findMany({ orderBy: { id: 'asc' } });
  }
  async saveFlow(
    a: AuthContext,
    id: string | null,
    input: { name: string; types?: RequestType[]; steps: FlowStep[] },
    ip?: string,
  ) {
    if (!hasPermission(a.permissions, 'rules.write')) throw new ForbiddenException();
    if (input.steps.length === 0) throw new BadRequestException('Luồng cần ít nhất một bước');
    const data = {
      name: input.name,
      conditions: { types: input.types ?? [] } as never,
      steps: input.steps as never,
    };
    const row = id
      ? await this.db.approvalFlow.update({ where: { id }, data })
      : await this.db.approvalFlow.create({ data });
    await this.audit.append({
      actorUserId: a.user.id,
      action: id ? 'approval_flow.update' : 'approval_flow.create',
      entity: 'approval_flow',
      entityId: row.id,
      after: input,
      ip,
    });
    return row;
  }
}
