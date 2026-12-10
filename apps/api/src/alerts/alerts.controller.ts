import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { AlertsService } from './alerts.service.js';

const listQuery = pageSchema.extend({
  status: z.enum(['open', 'acknowledged', 'resolved', 'dismissed']).optional(),
  kind: z
    .enum([
      'post_gap',
      'missing_checkout',
      'double_checkin',
      'out_of_geofence',
      'officer_manual_heavy',
      'abandon_suspect',
    ])
    .optional(),
  siteId: z.string().length(36).optional(),
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
const reassignSchema = z.object({ dispatchId: z.string().length(36) });
const closeSchema = z.object({ reason: z.string().min(1).max(255), dismiss: z.boolean().default(false) });

@Controller()
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get('alerts')
  @RequirePermissions('alerts.read')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.alerts.list(a, listQuery.parse(q));
  }
  @Get('alerts/:id')
  @RequirePermissions('alerts.read')
  get(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.alerts.get(a, id);
  }
  @Post('alerts/:id/ack')
  @HttpCode(200)
  @RequirePermissions('alerts.resolve')
  ack(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.alerts.acknowledge(a, id, r.ip);
  }
  @Post('alerts/:id/reassign')
  @HttpCode(200)
  @RequirePermissions('alerts.resolve')
  reassign(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.alerts.reassign(a, id, reassignSchema.parse(b).dispatchId, r.ip);
  }
  @Post('alerts/:id/close')
  @HttpCode(200)
  @RequirePermissions('alerts.resolve')
  close(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    const v = closeSchema.parse(b);
    return this.alerts.close(a, id, v.reason, v.dismiss, r.ip);
  }
  @Get('notifications')
  @RequirePermissions('alerts.read')
  mine(@Auth() a: AuthContext, @Query('unread') unread?: string) {
    return this.alerts.myNotifications(a, unread === 'true');
  }
  @Post('notifications/:id/read')
  @HttpCode(200)
  @RequirePermissions('alerts.read')
  read(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.alerts.markRead(a, id);
  }
}
