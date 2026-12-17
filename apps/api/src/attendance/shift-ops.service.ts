import { randomBytes } from 'node:crypto';
import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { accountsOfEmployees, detachFromStaffRequest, notifyEvent, recipientsOf } from '@bvsv/core';
import { shiftOccurrence, workDateOf } from '@bvsv/shared';
import { BookLockService } from '../book-lock/book-lock.service.js';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere } from '../scope/scope-where.js';
import { STORAGE, type Storage } from '../storage/storage.js';
import { reject } from './attendance.service.js';
import { DayService, toTimes, type Tx } from './day.service.js';

/**
 * Thao tác của cán bộ trên trang trực ca ngoài chấm công: báo nghỉ, đổi người trực thay, xem ảnh nhân viên.
 * Chỉ trước giờ khóa của ca và khi ca chưa có lượt chấm; sau đó chỉ sửa bằng đơn giải trình.
 */
@Injectable()
export class ShiftOpsService {
  constructor(
    private readonly clock: Clock,
    private readonly days: DayService,
    private readonly audit: AuditService,
    private readonly book: BookLockService,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}
  private get db() {
    return getPrisma();
  }

  /** Ca đang mở trong phạm vi, chưa khóa, chưa có lượt chấm hiệu lực. Chạy trong transaction, khóa hàng nhân viên. */
  private async openEntry(tx: Tx, a: AuthContext, id: string, now: Date) {
    const entry = found(
      await tx.rosterEntry.findFirst({
        where: { id, site: { id: { in: [...a.scope.siteIds] } } },
        include: { shiftTemplate: true },
      }),
      'Không tìm thấy ca',
    );
    await this.book.assertEditable('attendance', entry.workDate, null, a.user.id);
    await tx.$queryRaw`SELECT id FROM employees WHERE id = ${entry.employeeId} FOR UPDATE`;
    const occ = shiftOccurrence(fromDate(entry.workDate) as string, toTimes(entry.shiftTemplate));
    if (now > occ.lockAt) reject('locked', 'Ca đã khóa công, sửa bằng đơn giải trình');
    const day = await tx.attendanceDay.findUnique({
      where: {
        employeeId_workDate_shiftTemplateId: {
          employeeId: entry.employeeId,
          workDate: entry.workDate,
          shiftTemplateId: entry.shiftTemplateId,
        },
      },
    });
    if (day?.lockedAt) reject('locked', 'Công ngày đã khóa, sửa bằng đơn giải trình');
    const events = await tx.attendanceEvent.findMany({ where: { rosterEntryId: id } });
    const voided = new Set(events.filter((e) => e.voidsEventId).map((e) => e.voidsEventId as string));
    if (events.some((e) => e.kind !== 'void' && !voided.has(e.id)))
      reject('has_punches', 'Ca đã có lượt chấm; hủy lượt chấm trước hoặc dùng đơn giải trình');
    return entry;
  }

  /** Báo nghỉ (có phép / không phép). Ca vẫn giữ trong lịch để định biên báo thiếu người. */
  async markAbsence(
    a: AuthContext,
    id: string,
    input: { kind: 'leave' | 'absent' | 'sick' | 'unpaid' | 'training'; note?: string },
    ip?: string,
  ) {
    const now = this.clock.now();
    const marked = await this.db.$transaction(async (tx) => {
      const entry = await this.openEntry(tx, a, id, now);
      if (entry.status !== 'planned') reject('not_planned', 'Ca đã hủy hoặc đã đổi người');
      await tx.rosterEntry.update({
        where: { id },
        data: {
          absence: input.kind,
          absenceNote: input.note?.trim() || null,
          absenceBy: a.user.id,
          absenceAt: now,
        },
      });
      await this.days.recompute(tx, id, now);
      return entry;
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'roster.absence',
      entity: 'roster_entry',
      entityId: id,
      after: { absence: input.kind, note: input.note ?? null },
      ip,
    });
    // Nghỉ không phép / nghỉ báo muộn do cán bộ ghi: báo hành chính chi nhánh để xếp người bù.
    if (input.kind === 'absent')
      await notifyEvent(this.db, [recipientsOf(this.db, marked.siteId, 2, now)], a.user.id, {
        event: 'absence_marked',
        siteId: marked.siteId,
        employeeId: marked.employeeId,
        workDate: fromDate(marked.workDate) as string,
        shiftTemplateId: marked.shiftTemplateId,
        refId: id,
        actorName: a.user.fullName,
      } as never);
    return { id, absence: input.kind };
  }

  /** Bỏ báo nghỉ (báo nhầm) khi ca còn mở. */
  async clearAbsence(a: AuthContext, id: string, ip?: string) {
    const now = this.clock.now();
    let before: string | null = null;
    await this.db.$transaction(async (tx) => {
      const entry = await this.openEntry(tx, a, id, now);
      if (!entry.absence || entry.absence === 'swapped') reject('no_absence', 'Ca này không có báo nghỉ');
      before = entry.absence;
      await tx.rosterEntry.update({
        where: { id },
        data: { absence: null, absenceNote: null, absenceBy: null, absenceAt: null },
      });
      await this.days.recompute(tx, id, now);
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'roster.absence_clear',
      entity: 'roster_entry',
      entityId: id,
      before: { absence: before },
      ip,
    });
    return { id, absence: null };
  }

  /**
   * Đổi ca: người khác trực thay. Ca gốc chuyển `cancelled` + `absence = swapped` (vẫn hiện trên trang trực ca),
   * người thay nhận ca mới cùng ngày/ca/vị trí với nguồn `swap`.
   */
  async swap(a: AuthContext, id: string, input: { employeeId: string; note?: string }, ip?: string) {
    const now = this.clock.now();
    const result = await this.db.$transaction(async (tx) => {
      const entry = await this.openEntry(tx, a, id, now);
      if (entry.status !== 'planned') reject('not_planned', 'Ca đã hủy hoặc đã đổi người');
      if (input.employeeId === entry.employeeId) reject('same_employee', 'Chọn một người khác để trực thay');
      const emp = await tx.employee.findFirst({
        where: { AND: [{ id: input.employeeId }, employeeWhere({ ...a.scope, at: now })] },
        include: { person: { select: { fullName: true } } },
      });
      if (!emp) reject('employee_not_found', 'Không tìm thấy nhân viên trong phạm vi của bạn', 404);
      if (emp.status !== 'active') reject('employee_inactive', 'Nhân viên không ở trạng thái đang làm việc');
      const key = {
        employeeId: emp.id,
        workDate: entry.workDate,
        shiftTemplateId: entry.shiftTemplateId,
      };
      const existing = await tx.rosterEntry.findUnique({
        where: { employeeId_workDate_shiftTemplateId: key },
      });
      if (existing?.status === 'planned')
        throw new ConflictException({
          code: 'already_rostered',
          message: `${emp.person.fullName} đã có lịch ca này`,
        });
      const data = {
        siteId: entry.siteId,
        postId: entry.postId,
        source: 'swap' as const,
        status: 'planned' as const,
        absence: null,
        absenceNote: null,
        absenceBy: null,
        absenceAt: null,
      };
      const repl = existing
        ? await tx.rosterEntry.update({ where: { id: existing.id }, data })
        : await tx.rosterEntry.create({ data: { ...key, ...data } });
      await tx.rosterEntry.update({
        where: { id },
        data: {
          status: 'cancelled',
          absence: 'swapped',
          absenceNote:
            `Đổi cho ${emp.person.fullName}${input.note?.trim() ? `: ${input.note.trim()}` : ''}`.slice(
              0,
              255,
            ),
          absenceBy: a.user.id,
          absenceAt: now,
        },
      });
      return {
        replacement: { rosterEntryId: repl.id, employeeId: emp.id, fullName: emp.person.fullName },
        siteId: entry.siteId,
        workDate: fromDate(entry.workDate) as string,
        shiftTemplateId: entry.shiftTemplateId,
      };
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'roster.swap',
      entity: 'roster_entry',
      entityId: id,
      after: { ...result.replacement, note: input.note ?? null },
      ip,
    });
    await notifyEvent(
      this.db,
      [
        recipientsOf(this.db, result.siteId, 2, now),
        accountsOfEmployees(this.db, [result.replacement.employeeId]),
      ],
      a.user.id,
      {
        event: 'shift_swapped',
        siteId: result.siteId,
        employeeId: result.replacement.employeeId,
        employeeName: result.replacement.fullName,
        workDate: result.workDate,
        shiftTemplateId: result.shiftTemplateId,
        refId: id,
        actorName: a.user.fullName,
      } as never,
    );
    return { id, replacement: result.replacement };
  }

  /**
   * Trả người điều động dư về: hủy lệnh điều động của ca (chưa có lượt chấm), lịch ca về mục tiêu cũ hoặc hủy,
   * bỏ khỏi yêu cầu xin người bù. Đã chấm vào thì phải chấm ra trước (sửa sau bằng đơn giải trình nếu cần).
   */
  async release(a: AuthContext, id: string, note: string | undefined, ip?: string) {
    const now = this.clock.now();
    const d = await this.db.$transaction(async (tx) => {
      const entry = await this.openEntry(tx, a, id, now);
      if (entry.source !== 'dispatch') reject('not_dispatched', 'Chỉ trả về được người đến do điều động');
      const disp = await tx.dispatch.findUnique({ where: { rosterEntryId: id } });
      if (!disp || disp.status === 'cancelled')
        reject('no_dispatch', 'Không tìm thấy lệnh điều động của ca này');
      await tx.rosterEntry.update({
        where: { id },
        data: disp.fromSiteId
          ? { siteId: disp.fromSiteId, postId: null, source: 'plan' }
          : { status: 'cancelled' },
      });
      await detachFromStaffRequest(tx, disp.id);
      return tx.dispatch.update({ where: { id: disp.id }, data: { status: 'cancelled' } });
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'dispatch.release',
      entity: 'dispatch',
      entityId: d.id,
      before: { status: 'active' },
      after: { status: 'cancelled', note: note ?? null },
      ip,
    });
    return { id, dispatchId: d.id, released: true };
  }

  /** Ảnh hồ sơ nhân viên có lịch tại mục tiêu (quanh hôm nay) để cán bộ nhận diện. Ghi nhật ký truy cập. */
  async photo(a: AuthContext, siteId: string, employeeId: string) {
    const emp = await this.atSite(a, siteId, employeeId);
    const key = emp?.person.photoKey;
    if (!key) return null;
    const f = await this.storage.get(key);
    if (!f) return null;
    await this.audit.logAccess(a.user.id, 'employee', employeeId, 'photo');
    return f;
  }

  /**
   * Nhân viên "thuộc" mục tiêu với cán bộ trực ca: có lịch tại mục tiêu quanh hôm nay hoặc đang biên chế tại đó.
   * Mục tiêu phải trong phạm vi người gọi. Không thuộc thì null.
   */
  async atSite(a: AuthContext, siteId: string, employeeId: string) {
    const now = this.clock.now();
    if (!a.scope.siteIds.has(siteId)) return null;
    const today = workDateOf(now);
    const around = [-1, 0, 1].map((o) =>
      toDate(workDateOf(new Date(toDate(today).getTime() + o * 86400_000))),
    );
    return this.db.employee.findFirst({
      where: {
        id: employeeId,
        OR: [
          { roster: { some: { siteId, workDate: { in: around } } } },
          {
            assignments: {
              some: {
                siteId,
                fromDate: { lte: toDate(today) },
                OR: [{ toDate: null }, { toDate: { gte: toDate(today) } }],
              },
            },
          },
        ],
      },
      select: { id: true, personId: true, person: { select: { photoKey: true } } },
    });
  }

  /**
   * Chỉ huy/cán bộ cập nhật ảnh hồ sơ cho nhân viên thuộc mục tiêu mình (chụp bằng điện thoại trên trang trực ca).
   * Ghi nhật ký vết (`employee.photo`, `via: field`).
   */
  async setPhoto(
    a: AuthContext,
    siteId: string,
    employeeId: string,
    img: { buf: Buffer; ext: string; contentType: string },
    ip?: string,
  ) {
    const emp = await this.atSite(a, siteId, employeeId);
    if (!emp) reject('not_at_site', 'Nhân viên không có lịch hoặc biên chế tại mục tiêu này', 404);
    const key = `people/${employeeId}/${randomBytes(9).toString('base64url')}.${img.ext}`;
    await this.storage.put(key, img.buf, img.contentType);
    await this.db.person.update({ where: { id: emp.personId }, data: { photoKey: key } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee.photo',
      entity: 'employee',
      entityId: employeeId,
      before: { photoKey: emp.person.photoKey },
      after: { photoKey: key, via: 'field', siteId },
      ip,
    });
    return { hasPhoto: true };
  }
}
