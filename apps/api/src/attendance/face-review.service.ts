import { ConflictException, Injectable } from '@nestjs/common';
import { FACE_REVIEW_FLAGS } from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { AttendanceService, reject } from './attendance.service.js';

export type FaceReviewStatus = 'pending' | 'approved' | 'rejected' | 'all';

const flagsOf = (v: unknown): string[] => {
  const arr = Array.isArray(v) ? v : (v as { list?: unknown } | null)?.list;
  return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
};

/** Hậu kiểm lượt chấm mặt đã gắn cờ: quản lý duyệt (giữ) hoặc loại (hủy bằng sự kiện `void`). Lượt gốc không bị sửa. */
@Injectable()
export class FaceReviewService {
  constructor(
    private readonly attendance: AttendanceService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}
  private get db() {
    return getPrisma();
  }

  async list(
    a: AuthContext,
    q: {
      status: FaceReviewStatus;
      flag?: string;
      siteId?: string;
      from?: string;
      to?: string;
      limit: number;
    },
  ) {
    const now = this.clock.now();
    const to = q.to ? new Date(toDate(q.to).getTime() + 17 * 3600_000) : new Date(now.getTime() + 1000);
    const from = q.from
      ? new Date(toDate(q.from).getTime() - 7 * 3600_000)
      : new Date(to.getTime() - 7 * 86400_000);
    const flags = q.flag ? [q.flag] : [...FACE_REVIEW_FLAGS];
    const sites = q.siteId ? [q.siteId].filter((s) => a.scope.siteIds.has(s)) : [...a.scope.siteIds];
    const events = await this.db.attendanceEvent.findMany({
      where: {
        siteId: { in: sites },
        kind: { in: ['in', 'out'] },
        method: 'face',
        serverAt: { gte: from, lt: to },
        OR: flags.map((f) => ({ flags: { path: '$.list', array_contains: f } })),
      },
      orderBy: { serverAt: 'desc' },
      take: 1000,
      include: {
        employee: { select: { person: { select: { fullName: true } } } },
        site: { select: { code: true, name: true } },
      },
    });
    const ids = events.map((e) => e.id);
    const [voids, reviews] = await Promise.all([
      this.db.attendanceEvent.findMany({
        where: { kind: 'void', voidsEventId: { in: ids } },
        select: { voidsEventId: true },
      }),
      this.db.faceReview.findMany({ where: { eventId: { in: ids } } }),
    ]);
    const voided = new Set(voids.map((v) => v.voidsEventId));
    const review = new Map(reviews.map((r) => [r.eventId, r]));
    const rows = events
      .map((e) => {
        const r = review.get(e.id);
        const status = r ? r.decision : voided.has(e.id) ? 'rejected' : 'pending';
        return {
          id: e.id,
          kind: e.kind,
          at: e.serverAt.toISOString(),
          site: e.site,
          employeeId: e.employeeId,
          employee: e.employee.person.fullName,
          faceScore: e.faceScore,
          flags: flagsOf(e.flags).filter((f) => (FACE_REVIEW_FLAGS as readonly string[]).includes(f)),
          hasPhoto: Boolean(e.photoKey),
          status,
          decidedAt: r?.decidedAt.toISOString() ?? null,
          note: r?.note ?? null,
        };
      })
      .filter((r) => q.status === 'all' || r.status === q.status);
    return { total: rows.length, items: rows.slice(0, q.limit) };
  }

  async review(
    a: AuthContext,
    eventId: string,
    decision: 'approved' | 'rejected',
    note: string | undefined,
    ip?: string,
  ) {
    const ev = await this.db.attendanceEvent.findFirst({
      where: { id: eventId, siteId: { in: [...a.scope.siteIds] } },
    });
    if (!ev) reject('not_found', 'Không tìm thấy lượt chấm', 404);
    if (
      ev.method !== 'face' ||
      !flagsOf(ev.flags).some((f) => (FACE_REVIEW_FLAGS as readonly string[]).includes(f))
    )
      reject('not_flagged', 'Lượt chấm này không có cờ khuôn mặt cần duyệt');
    if (await this.db.faceReview.findUnique({ where: { eventId } }))
      throw new ConflictException({ code: 'already_reviewed', message: 'Lượt chấm đã được duyệt hoặc loại' });
    const text = note?.trim() || undefined;
    // Loại = hủy lượt chấm (sự kiện void); kiểm khóa công nằm trong voidEvent. Hủy trước, ghi quyết định sau.
    if (decision === 'rejected') await this.attendance.voidEvent(a, eventId, text ?? '');
    try {
      await this.db.faceReview.create({
        data: {
          eventId,
          decision,
          reviewerUserId: a.user.id,
          note: text ?? null,
          decidedAt: this.clock.now(),
        },
      });
    } catch {
      throw new ConflictException({ code: 'already_reviewed', message: 'Lượt chấm đã được duyệt hoặc loại' });
    }
    await this.audit.append({
      actorUserId: a.user.id,
      action: decision === 'approved' ? 'attendance.face_approve' : 'attendance.face_reject',
      entity: 'attendance_event',
      entityId: eventId,
      before: null,
      after: { decision, faceScore: ev.faceScore, note: text ?? null },
      ip,
    });
    return { id: eventId, decision };
  }
}
