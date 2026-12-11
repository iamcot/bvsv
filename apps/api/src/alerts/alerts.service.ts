import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { attachToStaffRequest, notify, recipientsOf, StaffRequestFull } from '@bvsv/core';
import { workDateOf } from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, paged, skipTake, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { siteWhere } from '../scope/scope-where.js';

type Status = 'open' | 'acknowledged' | 'resolved' | 'dismissed';
export interface ListAlerts {
  page: number;
  pageSize: number;
  status?: Status;
  kind?: string;
  siteId?: string;
  active?: boolean;
}

/** Cảnh báo (F-60/F-61): xem theo phạm vi, nhận (ack), chuyển người (liên kết điều động), đóng kèm lý do. */
@Injectable()
export class AlertsService {
  constructor(
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}
  private get db() {
    return getPrisma();
  }

  private view(a: {
    id: string;
    kind: string;
    siteId: string | null;
    postId: string | null;
    employeeId: string | null;
    workDate: Date;
    shiftTemplateId: string | null;
    expected: number | null;
    actual: number | null;
    level: number;
    status: string;
    openedAt: Date;
    ackBy: string | null;
    ackAt: Date | null;
    resolvedBy: string | null;
    resolvedAt: Date | null;
    resolution: unknown;
    gapMinutes: number;
    note?: string | null;
    createdBy?: string | null;
  }) {
    return {
      id: a.id,
      kind: a.kind,
      siteId: a.siteId,
      postId: a.postId,
      employeeId: a.employeeId,
      workDate: fromDate(a.workDate),
      shiftTemplateId: a.shiftTemplateId,
      expected: a.expected,
      actual: a.actual,
      missing:
        a.kind === 'post_gap' && a.expected !== null && a.actual !== null
          ? Math.max(0, a.expected - a.actual)
          : null,
      level: a.level,
      status: a.status,
      openedAt: a.openedAt.toISOString(),
      ackBy: a.ackBy,
      ackAt: a.ackAt?.toISOString() ?? null,
      resolvedBy: a.resolvedBy,
      resolvedAt: a.resolvedAt?.toISOString() ?? null,
      resolution: a.resolution,
      gapMinutes: a.gapMinutes,
      note: a.note ?? null,
      createdBy: a.createdBy ?? null,
    };
  }

  private async load(a: AuthContext, id: string) {
    const row = found(
      await this.db.alert.findFirst({ where: { AND: [{ id }, { siteId: { in: [...a.scope.siteIds] } }] } }),
    );
    return row;
  }

  async list(a: AuthContext, q: ListAlerts) {
    const where = {
      AND: [
        { site: siteWhere(a.scope) },
        q.status
          ? { status: q.status }
          : q.active
            ? { status: { in: ['open', 'acknowledged'] as Status[] } }
            : {},
        q.kind ? { kind: q.kind as never } : {},
        q.siteId ? { siteId: q.siteId } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.db.alert.findMany({
        where,
        orderBy: [{ status: 'asc' }, { level: 'desc' }, { openedAt: 'desc' }],
        ...skipTake(q),
      }),
      this.db.alert.count({ where }),
    ]);
    return paged(
      rows.map((r) => this.view(r)),
      total,
      q,
    );
  }

  async get(a: AuthContext, id: string) {
    return this.view(await this.load(a, id));
  }

  /**
   * Chỉ huy mục tiêu xin người bù: tạo cảnh báo `staff_request` (expected = số người cần) và báo ngay cho cán bộ phụ trách
   * mục tiêu (cấp 1) và hành chính chi nhánh (cấp 2). Xử lý như cảnh báo: nhận, gắn lệnh điều động, đóng. Leo thang nếu không ai nhận.
   */
  async createStaffRequest(
    a: AuthContext,
    input: { siteId: string; workDate: string; shiftTemplateId: string; headcount: number; reason: string },
    ip?: string,
  ) {
    const now = this.clock.now();
    if (!a.scope.siteIds.has(input.siteId)) found(null, 'Không tìm thấy mục tiêu');
    found(
      await this.db.shiftTemplate.findUnique({ where: { id: input.shiftTemplateId } }),
      'Không tìm thấy ca',
    );
    const today = workDateOf(now);
    const yesterday = workDateOf(new Date(toDate(today).getTime() - 86400_000));
    if (input.workDate < yesterday) throw new BadRequestException('Không xin người cho ngày đã qua');
    const dup = await this.db.alert.findFirst({
      where: {
        kind: 'staff_request',
        siteId: input.siteId,
        shiftTemplateId: input.shiftTemplateId,
        workDate: toDate(input.workDate),
        status: { in: ['open', 'acknowledged'] },
      },
    });
    if (dup)
      throw new ConflictException({
        code: 'already_requested',
        message: 'Đã có yêu cầu bù người cho ca này đang chờ xử lý',
      });
    const row = await this.db.alert.create({
      data: {
        kind: 'staff_request',
        siteId: input.siteId,
        postId: null,
        workDate: toDate(input.workDate),
        shiftTemplateId: input.shiftTemplateId,
        expected: input.headcount,
        level: 1,
        status: 'open',
        openedAt: now,
        note: input.reason.trim(),
        createdBy: a.user.id,
      },
    });
    const to = [
      ...new Set([
        ...(await recipientsOf(this.db, input.siteId, 1, now)),
        ...(await recipientsOf(this.db, input.siteId, 2, now)),
      ]),
    ].filter((u) => u !== a.user.id);
    await notify(this.db, to, {
      kind: 'alert',
      alertId: row.id,
      alertKind: 'staff_request',
      level: 1,
      siteId: input.siteId,
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'alert.staff_request',
      entity: 'alert',
      entityId: row.id,
      after: input,
      ip,
    });
    return this.view(row);
  }

  /** Nhận xử lý. Ngừng leo thang; chỉ nhận được cảnh báo đang mở. */
  async acknowledge(a: AuthContext, id: string, ip?: string) {
    const row = await this.load(a, id);
    const now = this.clock.now();
    const upd = await this.db.alert.updateMany({
      where: { id, status: 'open' },
      data: { status: 'acknowledged', ackBy: a.user.id, ackAt: now },
    });
    if (upd.count !== 1)
      throw new ConflictException(`Cảnh báo đang ở trạng thái ${row.status}, không thể nhận`);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'alert.ack',
      entity: 'alert',
      entityId: id,
      ip,
    });
    return this.get(a, id);
  }

  /** Chuyển người bổ sung: ghi lại lệnh điều động đã tạo (qua POST /dispatches) làm cách xử lý, rồi đóng cảnh báo. */
  async reassign(a: AuthContext, id: string, dispatchId: string, ip?: string) {
    const row = await this.load(a, id);
    // Lệnh vừa tạo đã tự gắn vào cảnh báo này (POST /dispatches): không làm lại.
    const attached = (row.resolution as { dispatchIds?: string[] } | null)?.dispatchIds ?? [];
    if (attached.includes(dispatchId)) return this.get(a, id);
    if (row.kind === 'staff_request' && row.status === 'resolved')
      throw new ConflictException({
        code: 'over_requested',
        message: `Yêu cầu chỉ xin ${row.expected ?? 1} người và đã đủ lệnh điều động`,
      });
    if (row.status === 'resolved' || row.status === 'dismissed')
      throw new ConflictException('Cảnh báo đã đóng');
    const d = found(
      await this.db.dispatch.findFirst({
        where: { id: dispatchId, toSiteId: row.siteId ?? '', status: { in: ['draft', 'active'] } },
      }),
      'Không tìm thấy lệnh điều động hợp lệ tới mục tiêu này',
    );
    if (row.kind === 'staff_request') {
      // Xin N người: gắn từng lệnh, đủ N thì đóng; không nhận quá số người đã xin.
      try {
        await this.db.$transaction((tx) =>
          attachToStaffRequest(
            tx,
            {
              dispatchId: d.id,
              siteId: row.siteId ?? '',
              workDate: row.workDate,
              shiftTemplateId: row.shiftTemplateId ?? '',
              alertId: row.id,
            },
            a.user.id,
            this.clock.now(),
          ),
        );
      } catch (e) {
        if (e instanceof StaffRequestFull)
          throw new ConflictException({ code: 'over_requested', message: e.message });
        throw e;
      }
    } else {
      await this.db.alert.update({
        where: { id },
        data: {
          status: 'resolved',
          resolvedBy: a.user.id,
          resolvedAt: this.clock.now(),
          ackBy: row.ackBy ?? a.user.id,
          ackAt: row.ackAt ?? this.clock.now(),
          resolution: {
            action: 'reassign',
            dispatchId: d.id,
            dispatchIds: [...attached, d.id],
            employeeId: d.employeeId,
          },
        },
      });
    }
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'alert.reassign',
      entity: 'alert',
      entityId: id,
      ip,
      after: { dispatchId: d.id },
    });
    return this.get(a, id);
  }

  /** Đóng thủ công kèm lý do bắt buộc (ví dụ: khách cho phép thiếu người, xử lý ngoài hệ thống). */
  async close(a: AuthContext, id: string, reason: string, dismiss: boolean, ip?: string) {
    const row = await this.load(a, id);
    if (row.status === 'resolved' || row.status === 'dismissed')
      throw new ConflictException('Cảnh báo đã đóng');
    if (!reason.trim()) throw new BadRequestException('Cần nhập lý do');
    await this.db.alert.update({
      where: { id },
      data: {
        status: dismiss ? 'dismissed' : 'resolved',
        resolvedBy: a.user.id,
        resolvedAt: this.clock.now(),
        resolution: { action: dismiss ? 'dismiss' : 'close', reason },
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: dismiss ? 'alert.dismiss' : 'alert.close',
      entity: 'alert',
      entityId: id,
      ip,
      after: { reason },
    });
    return this.get(a, id);
  }

  /** Cán bộ/người dùng xem thông báo trong ứng dụng của mình. */
  async myNotifications(a: AuthContext, unreadOnly: boolean) {
    const rows = await this.db.notification.findMany({
      where: { userId: a.user.id, channel: 'in_app', ...(unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((n) => ({
      id: n.id,
      payload: n.payload,
      createdAt: n.createdAt.toISOString(),
      readAt: n.readAt?.toISOString() ?? null,
    }));
  }

  async markRead(a: AuthContext, id: string) {
    const r = await this.db.notification.updateMany({
      where: { id, userId: a.user.id, readAt: null },
      data: { readAt: this.clock.now() },
    });
    return { updated: r.count };
  }
}
