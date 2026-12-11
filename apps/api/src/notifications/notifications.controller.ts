import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, type AuthedRequest } from '../auth/auth.decorators.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { NotificationsService } from './notifications.service.js';

const listQuery = z.object({
  unread: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .default(false),
  limit: z.coerce.number().int().min(1).max(100).default(100),
});
const subscribeSchema = z.object({
  endpoint: z.url().max(2000),
  keys: z.object({ p256dh: z.string().min(10).max(255), auth: z.string().min(4).max(255) }),
  app: z.enum(['field', 'admin']).default('field'),
});
const endpointSchema = z.object({ endpoint: z.string().min(10).max(2000) });

/** Thông báo của chính người dùng: ai đăng nhập cũng dùng được (không cần quyền cảnh báo). */
@Controller()
export class NotificationsController {
  constructor(private readonly svc: NotificationsService) {}

  @Get('notifications')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.list(a, listQuery.parse(q));
  }
  @Get('notifications/unread-count')
  unread(@Auth() a: AuthContext) {
    return this.svc.unreadCount(a);
  }
  @Post('notifications/read-all')
  @HttpCode(200)
  readAll(@Auth() a: AuthContext) {
    return this.svc.markAllRead(a);
  }
  @Post('notifications/:id/read')
  @HttpCode(200)
  read(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.svc.markRead(a, id);
  }

  @Get('push/config')
  config() {
    return this.svc.config();
  }
  @Post('push/status')
  @HttpCode(200)
  status(@Auth() a: AuthContext, @Body() b: unknown) {
    const e = z.object({ endpoint: z.string().max(2000).optional() }).parse(b ?? {});
    return this.svc.status(a, e.endpoint);
  }
  @Post('push/subscribe')
  @HttpCode(200)
  subscribe(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    const ua = r.headers['user-agent'];
    return this.svc.subscribe(a, subscribeSchema.parse(b), Array.isArray(ua) ? ua[0] : ua);
  }
  @Post('push/unsubscribe')
  @HttpCode(200)
  unsubscribe(@Auth() a: AuthContext, @Body() b: unknown) {
    return this.svc.unsubscribe(a, endpointSchema.parse(b).endpoint);
  }
  @Post('push/test')
  @HttpCode(200)
  test(@Auth() a: AuthContext) {
    return this.svc.test(a);
  }
}
