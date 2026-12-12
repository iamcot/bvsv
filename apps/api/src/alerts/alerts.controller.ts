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
      'staff_request',
      'face_mismatch',
      'face_uncertain',
    ])
    .optional(),
  siteId: z.string().length(36).optional(),
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
const staffRequestSchema = z.object({
  siteId: z.string().length(36),
  workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shiftTemplateId: z.string().length(36),
  headcount: z.number().int().min(1).max(50).optional(),
  reason: z.string().trim().min(3).max(500),
});
const reassignSchema = z.object({ dispatchId: z.string().length(36) });
const bulkSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('ack'), ids: z.array(z.string().length(36)).min(1).max(200) }),
  z.object({
    action: z.literal('close'),
    ids: z.array(z.string().length(36)).min(1).max(200),
    reason: z.string().trim().min(1).max(255),
    dismiss: z.boolean().default(false),
  }),
]);
const closeSchema = z.object({ reason: z.string().min(1).max(255), dismiss: z.boolean().default(false) });

@Controller()
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get('alerts')
  @RequirePermissions('alerts.read')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.alerts.list(a, listQuery.parse(q));
  }
  /** Chỉ huy mục tiêu xin người bù (không cần quyền điều động). */
  @Post('alerts/staff-requests')
  @HttpCode(201)
  @RequirePermissions('attendance.write')
  staffRequest(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.alerts.createStaffRequest(a, staffRequestSchema.parse(b), r.ip);
  }
  /** Xử lý hàng loạt (nhận xử lý hoặc đóng nhiều cảnh báo): trả số dòng thành công và danh sách dòng lỗi. */
  @Post('alerts/bulk')
  @HttpCode(200)
  @RequirePermissions('alerts.resolve')
  bulk(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.alerts.bulk(a, bulkSchema.parse(b), r.ip);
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
}
