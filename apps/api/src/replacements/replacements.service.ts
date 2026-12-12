import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { shiftOccurrence } from '@bvsv/shared';
import { toTimes } from '../attendance/day.service.js';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, paged, skipTake, toDate } from '../common/http.js';
import { DispatchService } from '../dispatch/dispatch.service.js';
import { StandardsService } from '../dispatch/standards.service.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import {
  ACTIVE_STATUSES,
  ensureReplacement,
  isOverdue,
  REASON_LABEL,
  type ReplacementReason,
} from './replacement-core.js';

type Status = 'open' | 'proposed' | 'confirmed' | 'covered' | 'unfilled' | 'cancelled';

export interface ListQuery {
  page: number;
  pageSize: number;
  /** `active` = open + proposed + confirmed (mặc định). */
  status?: Status | 'active';
  siteId?: string;
  from?: string;
  to?: string;
}

/**
 * Quản lý ca thay thế (D11): ca đã xếp mà người được xếp vắng → yêu cầu `open` → chọn người thay (`proposed`/`confirmed`
 * qua lệnh điều động) → người thay chấm vào thì `covered`. Mọi chuyển trạng thái ghi nhật ký; phạm vi theo mục tiêu.
 */
@Injectable()
export class ReplacementsService {
  private readonly db = getPrisma();
  constructor(
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly dispatch: DispatchService,
    private readonly standards: StandardsService,
  ) {}

  private inScope(a: AuthContext, siteId: string) {
    return a.scope.siteIds.has(siteId);
  }

  private async load(a: AuthContext, id: string) {
    const r = found(await this.db.shiftReplacement.findUnique({ where: { id } }));
    if (!this.inScope(a, r.siteId)) found(null);
    return r;
  }

  /** Yêu cầu đã có người chấm vào đúng ca thì chuyển `covered` (không sửa dữ liệu chấm công). */
  private async syncCovered(siteIds: string[]) {
    const rows = await this.db.shiftReplacement.findMany({
      where: { siteId: { in: siteIds }, status: { in: ['proposed', 'confirmed'] }, dispatchId: { not: null } },
      select: { id: true, dispatchId: true },
      take: 500,
    });
    if (!rows.length) return;
    const disp = await this.db.dispatch.findMany({
      where: { id: { in: rows.map((r) => r.dispatchId!) }, status: 'active' },
      select: { id: true, rosterEntryId: true },
    });
    const entryIds = disp.map((d) => d.rosterEntryId).filter((x): x is string => Boolean(x));
    if (!entryIds.length) return;
    const events = await this.db.attendanceEvent.findMany({
      where: { rosterEntryId: { in: entryIds }, kind: { in: ['in', 'adjust_in', 'void'] } },
      select: { id: true, rosterEntryId: true, kind: true, voidsEventId: true },
    });
    const voided = new Set(events.filter((e) => e.kind === 'void').map((e) => e.voidsEventId));
    const punched = new Set(
      events.filter((e) => e.kind !== 'void' && !voided.has(e.id)).map((e) => e.rosterEntryId),
    );
    const now = this.clock.now();
    for (const r of rows) {
      const d = disp.find((x) => x.id === r.dispatchId);
      if (d?.rosterEntryId && punched.has(d.rosterEntryId)) {
        await this.db.shiftReplacement.update({
          where: { id: r.id },
          data: { status: 'covered', coveredAt: now },
        });
        await this.audit.append({
          actorUserId: null,
          action: 'replacement.covered',
          entity: 'shift_replacement',
          entityId: r.id,
          after: { status: 'covered' },
        });
      }
    }
  }

  async list(a: AuthContext, q: ListQuery) {
    const siteIds = [...a.scope.siteIds];
    if (!siteIds.length) return paged([], 0, q);
    await this.syncCovered(siteIds);
    const status = q.status ?? 'active';
    const where = {
      siteId: q.siteId ? (this.inScope(a, q.siteId) ? q.siteId : '-') : { in: siteIds },
      status: status === 'active' ? { in: [...ACTIVE_STATUSES] } : status,
      ...(q.from || q.to
        ? { workDate: { ...(q.from ? { gte: toDate(q.from) } : {}), ...(q.to ? { lte: toDate(q.to) } : {}) } }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.shiftReplacement.findMany({
        where: where as never,
        orderBy: [{ deadlineAt: 'asc' }, { createdAt: 'asc' }],
        ...skipTake(q),
      }),
      this.db.shiftReplacement.count({ where: where as never }),
    ]);
    return paged(await this.views(rows), total, q);
  }

  private async views(rows: Awaited<ReturnType<typeof this.db.shiftReplacement.findMany>>) {
    const now = this.clock.now();
    const empIds = [
      ...new Set(rows.flatMap((r) => [r.absentEmployeeId, r.replacementEmployeeId]).filter(Boolean)),
    ] as string[];
    const [emps, sites, shifts, disp] = await Promise.all([
      this.db.employee.findMany({
        where: { id: { in: empIds } },
        select: { id: true, person: { select: { fullName: true } } },
      }),
      this.db.site.findMany({
        where: { id: { in: [...new Set(rows.map((r) => r.siteId))] } },
        select: { id: true, name: true },
      }),
      this.db.shiftTemplate.findMany({
        where: { id: { in: [...new Set(rows.map((r) => r.shiftTemplateId))] } },
        select: { id: true, name: true, startTime: true, endTime: true },
      }),
      this.db.dispatch.findMany({
        where: { id: { in: rows.map((r) => r.dispatchId).filter((x): x is string => Boolean(x)) } },
        select: { id: true, status: true, fromSiteId: true },
      }),
    ]);
    const name = (id: string | null) => emps.find((e) => e.id === id)?.person.fullName ?? null;
    return rows.map((r) => {
      const sh = shifts.find((s) => s.id === r.shiftTemplateId);
      const d = disp.find((x) => x.id === r.dispatchId);
      return {
        id: r.id,
        rosterEntryId: r.rosterEntryId,
        site: { id: r.siteId, name: sites.find((s) => s.id === r.siteId)?.name ?? '' },
        workDate: fromDate(r.workDate),
        shift: sh ? { id: sh.id, name: sh.name, startTime: sh.startTime, endTime: sh.endTime } : null,
        absent: { id: r.absentEmployeeId, fullName: name(r.absentEmployeeId) },
        replacement: r.replacementEmployeeId
          ? { id: r.replacementEmployeeId, fullName: name(r.replacementEmployeeId) }
          : null,
        reason: r.reason,
        reasonLabel: REASON_LABEL[r.reason as ReplacementReason] ?? r.reason,
        source: r.source,
        status: r.status,
        dispatchId: r.dispatchId,
        dispatchStatus: d?.status ?? null,
        deadlineAt: r.deadlineAt.toISOString(),
        overdue: isOverdue(r.status, r.deadlineAt, now),
        note: r.note,
        coveredAt: r.coveredAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      };
    });
  }

  /** Tạo tay cho một ca đã xếp (bỏ ca, nghỉ ngang...). */
  async create(
    a: AuthContext,
    input: { rosterEntryId: string; reason: Exclude<ReplacementReason, never>; note?: string },
    ip?: string,
  ) {
    const now = this.clock.now();
    const id = await this.db.$transaction(async (tx) => {
      const e = found(
        await tx.rosterEntry.findUnique({
          where: { id: input.rosterEntryId },
          include: { shiftTemplate: true },
        }),
        'Không tìm thấy ca',
      );
      if (!this.inScope(a, e.siteId)) found(null);
      if (e.status !== 'planned') throw new ConflictException('Ca đã hủy hoặc đã đổi người');
      const occ = shiftOccurrence(fromDate(e.workDate)!, toTimes(e.shiftTemplate));
      if (now >= occ.endAt) throw new BadRequestException('Ca đã kết thúc');
      return ensureReplacement(
        tx,
        e,
        { reason: input.reason, source: 'manual', note: input.note ?? null, createdBy: a.user.id },
        now,
      );
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'replacement.create',
      entity: 'shift_replacement',
      entityId: id,
      after: { rosterEntryId: input.rosterEntryId, reason: input.reason },
      ip,
    });
    const row = found(await this.db.shiftReplacement.findUnique({ where: { id } }));
    return (await this.views([row]))[0];
  }

  /** Gợi ý người thay: dùng chung bộ gợi ý điều động (rảnh trước, gần mục tiêu), kèm kiểm tra tiêu chuẩn mục tiêu. */
  async candidates(a: AuthContext, id: string, q: { q?: string; limit: number }) {
    const r = await this.load(a, id);
    const day = fromDate(r.workDate)!;
    const res = await this.dispatch.candidates(a, {
      toSiteId: r.siteId,
      workDate: day,
      shiftTemplateId: r.shiftTemplateId,
      q: q.q,
      onlyFree: true,
      limit: q.limit,
    });
    const items = [];
    for (const c of res.items) {
      if (c.id === r.absentEmployeeId) continue;
      const std = await this.standards.check(c.id, r.siteId, day);
      items.push({ ...c, standardOk: std.ok, standardUnmet: std.unmet, enforcement: std.enforcement });
    }
    return { ...res, items };
  }

  /**
   * Chọn người thay: tạo lệnh điều động tới mục tiêu của ca (có hiệu lực ngay nếu người đó thuộc phạm vi của bạn,
   * ngược lại chờ bên quản lý xác nhận ⇒ `proposed`). Chọn lại người khác thì hủy lệnh cũ (nếu chưa chấm).
   */
  async assign(
    a: AuthContext,
    id: string,
    input: { employeeId: string; exceptionApproved?: boolean; exceptionReason?: string },
    ip?: string,
  ) {
    const r = await this.load(a, id);
    if (r.status !== 'open' && r.status !== 'proposed' && r.status !== 'confirmed')
      throw new ConflictException('Yêu cầu này đã đóng');
    if (input.employeeId === r.absentEmployeeId)
      throw new BadRequestException('Người thay trùng người vắng');
    if (r.status !== 'open' && r.dispatchId && r.replacementEmployeeId === input.employeeId)
      throw new ConflictException('Người này đã được chọn thay');
    const absent = await this.db.employee.findUnique({
      where: { id: r.absentEmployeeId },
      select: { person: { select: { fullName: true } } },
    });
    if (r.dispatchId) await this.dispatch.cancel(a, r.dispatchId, ip);
    const d = await this.dispatch.create(
      a,
      {
        employeeId: input.employeeId,
        toSiteId: r.siteId,
        workDate: fromDate(r.workDate)!,
        shiftTemplateId: r.shiftTemplateId,
        reason: `Thay ca cho ${absent?.person.fullName ?? 'nhân viên vắng'} (${REASON_LABEL[r.reason as ReplacementReason] ?? r.reason})`,
        replacesEmployeeId: r.absentEmployeeId,
        exceptionApproved: input.exceptionApproved,
        exceptionReason: input.exceptionReason,
      },
      ip,
    );
    const active = d.status === 'active';
    await this.db.shiftReplacement.update({
      where: { id },
      data: {
        status: active ? 'confirmed' : 'proposed',
        replacementEmployeeId: input.employeeId,
        dispatchId: d.id,
        confirmedBy: active ? a.user.id : null,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'replacement.assign',
      entity: 'shift_replacement',
      entityId: id,
      before: { status: r.status },
      after: { status: active ? 'confirmed' : 'proposed', employeeId: input.employeeId, dispatchId: d.id },
      ip,
    });
    return (await this.views([found(await this.db.shiftReplacement.findUnique({ where: { id } }))]))[0];
  }

  /** Xác nhận lệnh điều động của người thay đang chờ (bên quản lý người đó). */
  async confirm(a: AuthContext, id: string, ip?: string) {
    const r = await this.load(a, id);
    if (r.status !== 'proposed' || !r.dispatchId) throw new ConflictException('Không có đề xuất chờ xác nhận');
    await this.dispatch.confirm(a, r.dispatchId, ip);
    await this.db.shiftReplacement.update({
      where: { id },
      data: { status: 'confirmed', confirmedBy: a.user.id },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'replacement.confirm',
      entity: 'shift_replacement',
      entityId: id,
      before: { status: 'proposed' },
      after: { status: 'confirmed' },
      ip,
    });
    return (await this.views([found(await this.db.shiftReplacement.findUnique({ where: { id } }))]))[0];
  }

  /** Đóng yêu cầu: `unfilled` (không tìm được người) hoặc `cancelled` (không cần nữa). Hủy lệnh điều động nếu chưa chấm. */
  async close(
    a: AuthContext,
    id: string,
    input: { status: 'unfilled' | 'cancelled'; note?: string },
    ip?: string,
  ) {
    const r = await this.load(a, id);
    if (r.status === 'covered' || r.status === 'cancelled' || r.status === 'unfilled')
      throw new ConflictException('Yêu cầu này đã đóng');
    if (input.status === 'unfilled' && !input.note?.trim())
      throw new BadRequestException('Ghi lý do không thay được');
    if (r.dispatchId) {
      try {
        await this.dispatch.cancel(a, r.dispatchId, ip);
      } catch (e) {
        if (e instanceof ForbiddenException) throw e;
        throw e;
      }
    }
    await this.db.shiftReplacement.update({
      where: { id },
      data: {
        status: input.status,
        dispatchId: null,
        replacementEmployeeId: null,
        note: input.note?.trim().slice(0, 255) ?? r.note,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: `replacement.${input.status}`,
      entity: 'shift_replacement',
      entityId: id,
      before: { status: r.status },
      after: { status: input.status, note: input.note ?? null },
      ip,
    });
    return (await this.views([found(await this.db.shiftReplacement.findUnique({ where: { id } }))]))[0];
  }
}
