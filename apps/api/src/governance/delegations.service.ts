import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { hasPermission } from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { found, paged, skipTake } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import { AuthContextService, type AuthContext } from '../scope/auth-context.service.js';

export const MAX_DELEGATION_DAYS = 90;

export interface CreateDelegation {
  toUsername: string;
  fromAt?: Date;
  toAt: Date;
  reason?: string;
  /** Chỉ quản trị hệ thống: ủy quyền thay người khác. */
  fromUserId?: string;
}

type Status = 'upcoming' | 'active' | 'ended';

/**
 * Ủy quyền tạm thời (F-04): người nhận được thêm PHẠM VI dữ liệu (đơn vị/mục tiêu) của người ủy quyền trong khoảng thời gian,
 * KHÔNG nhận thêm quyền thao tác (người nhận phải tự có vai trò phù hợp). Hiệu lực tính ở `scopeInputOf`.
 */
@Injectable()
export class DelegationsService {
  constructor(
    private readonly audit: AuditService,
    private readonly ctx: AuthContextService,
    private readonly clock: Clock,
  ) {}
  private get db() {
    return getPrisma();
  }
  private isAdmin(a: AuthContext): boolean {
    return hasPermission(a.permissions, 'delegations.admin');
  }

  private status(d: { fromAt: Date; toAt: Date }, now: Date): Status {
    return d.toAt <= now ? 'ended' : d.fromAt > now ? 'upcoming' : 'active';
  }

  private view(
    d: {
      id: string;
      fromUserId: string;
      toUserId: string;
      fromAt: Date;
      toAt: Date;
      reason: string | null;
      approvedBy: string | null;
      from: { username: string; fullName: string };
      to: { username: string; fullName: string };
    },
    now: Date,
  ) {
    return {
      id: d.id,
      from: { id: d.fromUserId, username: d.from.username, fullName: d.from.fullName },
      to: { id: d.toUserId, username: d.to.username, fullName: d.to.fullName },
      fromAt: d.fromAt.toISOString(),
      toAt: d.toAt.toISOString(),
      reason: d.reason,
      approvedBy: d.approvedBy,
      status: this.status(d, now),
    };
  }

  async list(a: AuthContext, q: { page: number; pageSize: number; status?: Status }) {
    const now = this.clock.now();
    const mine = { OR: [{ fromUserId: a.user.id }, { toUserId: a.user.id }] };
    const byStatus =
      q.status === 'ended'
        ? { toAt: { lte: now } }
        : q.status === 'upcoming'
          ? { fromAt: { gt: now }, toAt: { gt: now } }
          : q.status === 'active'
            ? { fromAt: { lte: now }, toAt: { gt: now } }
            : {};
    const where = { AND: [this.isAdmin(a) ? {} : mine, byStatus] };
    const [rows, total] = await Promise.all([
      this.db.delegation.findMany({
        where,
        orderBy: { fromAt: 'desc' },
        include: {
          from: { select: { username: true, fullName: true } },
          to: { select: { username: true, fullName: true } },
        },
        ...skipTake(q),
      }),
      this.db.delegation.count({ where }),
    ]);
    return paged(
      rows.map((r) => this.view(r, now)),
      total,
      q,
    );
  }

  async create(a: AuthContext, input: CreateDelegation, ip?: string) {
    const now = this.clock.now();
    if (input.fromUserId && input.fromUserId !== a.user.id && !this.isAdmin(a))
      throw new ForbiddenException('Chỉ quản trị hệ thống được ủy quyền thay người khác');
    const fromUserId = input.fromUserId ?? a.user.id;
    const fromAt = input.fromAt ?? now;
    if (input.toAt <= fromAt) throw new BadRequestException('Thời điểm kết thúc phải sau thời điểm bắt đầu');
    if (input.toAt <= now) throw new BadRequestException('Thời điểm kết thúc đã qua');
    if (input.toAt.getTime() - fromAt.getTime() > MAX_DELEGATION_DAYS * 86400_000)
      throw new BadRequestException(
        `Ủy quyền tối đa ${MAX_DELEGATION_DAYS} ngày; cần dài hơn thì tạo lại khi hết hạn`,
      );

    const to = await this.db.user.findUnique({ where: { username: input.toUsername.trim().toLowerCase() } });
    if (!to || to.status !== 'active')
      throw new BadRequestException('Không tìm thấy tài khoản người nhận (hoặc đã khóa)');
    if (to.id === fromUserId) throw new BadRequestException('Không thể ủy quyền cho chính mình');
    const from = found(
      await this.db.user.findUnique({ where: { id: fromUserId } }),
      'Không tìm thấy người ủy quyền',
    );
    if ((await this.db.userRole.count({ where: { userId: fromUserId } })) === 0)
      throw new BadRequestException('Người ủy quyền chưa có vai trò nào để ủy quyền');

    const overlap = await this.db.delegation.findFirst({
      where: { fromUserId, toUserId: to.id, fromAt: { lt: input.toAt }, toAt: { gt: fromAt } },
    });
    if (overlap) throw new ConflictException('Đã có ủy quyền cùng cặp người trong khoảng thời gian này');

    const row = await this.db.delegation.create({
      data: {
        fromUserId,
        toUserId: to.id,
        fromAt,
        toAt: input.toAt,
        reason: input.reason?.trim() || null,
        approvedBy: fromUserId === a.user.id ? null : a.user.id,
      },
      include: {
        from: { select: { username: true, fullName: true } },
        to: { select: { username: true, fullName: true } },
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'delegation.create',
      entity: 'delegation',
      entityId: row.id,
      after: { from: from.username, to: to.username, fromAt, toAt: input.toAt, reason: row.reason },
      ip,
    });
    await this.ctx.invalidateAll();
    return this.view(row, now);
  }

  /** Thu hồi: chưa hiệu lực thì xóa; đang hiệu lực thì kết thúc ngay (giữ vết). Người ủy quyền hoặc quản trị làm được. */
  async revoke(a: AuthContext, id: string, ip?: string) {
    const now = this.clock.now();
    const d = found(await this.db.delegation.findUnique({ where: { id } }), 'Không tìm thấy ủy quyền');
    if (d.fromUserId !== a.user.id && !this.isAdmin(a) && d.approvedBy !== a.user.id)
      throw new ForbiddenException('Bạn không được thu hồi ủy quyền này');
    if (d.toAt <= now) throw new ConflictException('Ủy quyền đã hết hạn');
    if (d.fromAt > now) await this.db.delegation.delete({ where: { id } });
    else await this.db.delegation.update({ where: { id }, data: { toAt: now } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'delegation.revoke',
      entity: 'delegation',
      entityId: id,
      before: { fromAt: d.fromAt, toAt: d.toAt },
      ip,
    });
    await this.ctx.invalidateAll();
    return { ok: true };
  }
}
