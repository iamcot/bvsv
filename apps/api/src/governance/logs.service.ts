import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paged, skipTake } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';

export interface LogQuery {
  page: number;
  pageSize: number;
  from?: Date;
  to?: Date;
  userId?: string;
  entity?: string;
  action?: string;
}

const actor = { select: { username: true, fullName: true } } as const;

/** Xem nhật ký hệ thống: nhật ký thay đổi dữ liệu (chuỗi băm) và nhật ký xem dữ liệu nhạy cảm. Chỉ đọc. */
@Injectable()
export class LogsService {
  constructor(private readonly audit: AuditService) {}
  private get db() {
    return getPrisma();
  }

  private range(q: LogQuery) {
    return q.from || q.to
      ? { at: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lt: q.to } : {}) } }
      : {};
  }

  async changes(q: LogQuery) {
    const where = {
      ...this.range(q),
      ...(q.userId ? { actorUserId: q.userId } : {}),
      ...(q.entity ? { entity: q.entity } : {}),
      ...(q.action ? { action: { startsWith: q.action } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.auditLog.findMany({
        where,
        orderBy: { id: 'desc' },
        include: { actor: actor },
        ...skipTake(q),
      }),
      this.db.auditLog.count({ where }),
    ]);
    return paged(
      rows.map((r) => ({
        id: r.id.toString(),
        at: r.at.toISOString(),
        actor: r.actor ? { id: r.actorUserId, username: r.actor.username, fullName: r.actor.fullName } : null,
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        before: r.before,
        after: r.after,
        ip: r.ip,
      })),
      total,
      q,
    );
  }

  async accesses(q: LogQuery) {
    const where = {
      ...this.range(q),
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.entity ? { entity: q.entity } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.accessLog.findMany({ where, orderBy: { id: 'desc' }, ...skipTake(q) }),
      this.db.accessLog.count({ where }),
    ]);
    const users = await this.db.user.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.userId))] } },
      select: { id: true, username: true, fullName: true },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    return paged(
      rows.map((r) => ({
        id: r.id.toString(),
        at: r.at.toISOString(),
        user: byId.get(r.userId) ?? { id: r.userId, username: '?', fullName: '(đã xóa)' },
        entity: r.entity,
        entityId: r.entityId,
        field: r.field,
      })),
      total,
      q,
    );
  }

  /** Kiểm tra chuỗi băm của nhật ký thay đổi. */
  async verify() {
    const broken = await this.audit.verify();
    return { ok: broken === null, brokenAtId: broken === null ? null : broken.toString() };
  }
}
