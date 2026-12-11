import { Injectable } from '@nestjs/common';
import { endpointHash, notify, pushConfig } from '@bvsv/core';
import { Clock } from '../common/clock.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';

export interface SubscribeInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  app: 'field' | 'admin';
}

/** Chuông trong ứng dụng (của chính người dùng) và đăng ký Web Push cho trình duyệt. */
@Injectable()
export class NotificationsService {
  constructor(private readonly clock: Clock) {}
  private get db() {
    return getPrisma();
  }

  async list(a: AuthContext, q: { unread: boolean; limit: number }) {
    const rows = await this.db.notification.findMany({
      where: { userId: a.user.id, channel: 'in_app', ...(q.unread ? { readAt: null } : {}) },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    });
    return rows.map((n) => ({
      id: n.id,
      payload: n.payload,
      createdAt: n.createdAt.toISOString(),
      readAt: n.readAt?.toISOString() ?? null,
    }));
  }

  async unreadCount(a: AuthContext) {
    const unread = await this.db.notification.count({
      where: { userId: a.user.id, channel: 'in_app', readAt: null },
    });
    return { unread };
  }

  async markRead(a: AuthContext, id: string) {
    const r = await this.db.notification.updateMany({
      where: { id, userId: a.user.id, readAt: null },
      data: { readAt: this.clock.now() },
    });
    return { updated: r.count };
  }

  async markAllRead(a: AuthContext) {
    const r = await this.db.notification.updateMany({
      where: { userId: a.user.id, channel: 'in_app', readAt: null },
      data: { readAt: this.clock.now() },
    });
    return { updated: r.count };
  }

  config() {
    const cfg = pushConfig();
    return { enabled: !!cfg, publicKey: cfg?.publicKey ?? null };
  }

  /** Bật push cho trình duyệt này. Endpoint đã có (kể cả của tài khoản khác trên cùng máy) thì chuyển sang người này. */
  async subscribe(a: AuthContext, input: SubscribeInput, userAgent?: string) {
    const hash = endpointHash(input.endpoint);
    const data = {
      userId: a.user.id,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      app: input.app,
      userAgent: userAgent?.slice(0, 255) ?? null,
      failCount: 0,
    };
    await this.db.pushSubscription.upsert({
      where: { endpointHash: hash },
      create: { endpointHash: hash, ...data },
      update: data,
    });
    return { ok: true, devices: await this.db.pushSubscription.count({ where: { userId: a.user.id } }) };
  }

  async unsubscribe(a: AuthContext, endpoint: string) {
    const r = await this.db.pushSubscription.deleteMany({
      where: { endpointHash: endpointHash(endpoint), userId: a.user.id },
    });
    return { removed: r.count };
  }

  /** Trạng thái của trình duyệt đang gọi (đã bật trên máy chủ chưa) + số máy của tài khoản. */
  async status(a: AuthContext, endpoint?: string) {
    const [devices, mine] = await Promise.all([
      this.db.pushSubscription.count({ where: { userId: a.user.id } }),
      endpoint
        ? this.db.pushSubscription.findFirst({
            where: { endpointHash: endpointHash(endpoint), userId: a.user.id },
            select: { id: true },
          })
        : null,
    ]);
    return { ...this.config(), devices, thisDevice: !!mine };
  }

  /** Gửi thử: ghi chuông + đẩy tới mọi máy của chính người dùng, trả kết quả đẩy. */
  async test(a: AuthContext) {
    const payload = {
      kind: 'test',
      message: `Gửi lúc ${this.clock.now().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}`,
    };
    return { push: await notify(this.db, [a.user.id], payload, { awaitPush: true }) };
  }
}
