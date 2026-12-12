import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr, pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { RequestsService } from './requests.service.js';
import { StaffService } from './staff.service.js';

const id = z.string().length(36);
const iso = z.string().datetime({ offset: true });
const type = z.enum(['forgot_in', 'forgot_out', 'wrong_person', 'dispatch', 'other', 'leave', 'swap']);
const createSchema = z.object({
  employeeId: id,
  workDate: dateStr,
  toDate: dateStr.optional(),
  rosterEntryId: id.optional(),
  type,
  proposed: z.object({
    inAt: iso.optional(),
    outAt: iso.optional(),
    voidEventId: id.optional(),
    siteId: id.optional(),
    shiftTemplateId: id.optional(),
    postId: id.optional(),
    toEmployeeId: id.optional(),
    backRosterEntryId: id.optional(),
    leaveKind: z.enum(['paid', 'sick', 'unpaid', 'training']).optional(),
  }),
  reason: z.string().min(1).max(1000),
  attachments: z.array(z.string().max(255)).max(10).optional(),
});
const listQuery = pageSchema.extend({
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional(),
  view: z.enum(['mine', 'to_approve', 'all']).optional(),
});
const decisionSchema = z.object({ note: z.string().max(500).optional() });
const flowSchema = z.object({
  name: z.string().min(1).max(100),
  types: z.array(type).optional(),
  steps: z
    .array(
      z.object({
        role: z.string().min(1).max(32),
        ifAgeDaysOver: z.number().int().min(0).max(365).optional(),
      }),
    )
    .min(1)
    .max(6),
});

@Controller()
export class RequestsController {
  constructor(
    private readonly requests: RequestsService,
    private readonly staff: StaffService,
  ) {}

  /** "Nhân viên của tôi" (trang cán bộ chỉ huy): biên chế tại mục tiêu mình phụ trách + chính mình, lịch ca sắp tới. */
  @Get('staff/mine')
  @RequirePermissions('roster.read')
  myStaff(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.staff.mine(
      a,
      z.object({ siteId: id.optional(), days: z.coerce.number().int().min(1).max(31).default(14) }).parse(q),
    );
  }

  @Post('requests')
  @RequirePermissions('requests.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.requests.create(a, createSchema.parse(b), r.ip);
  }
  /** Người lập (requests.write) hoặc người duyệt (requests.approve) đều xem được. */
  @Get('requests')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.requests.list(a, listQuery.parse(q));
  }
  @Get('requests/:id')
  get(@Auth() a: AuthContext, @Param('id') i: string) {
    return this.requests.get(a, i);
  }
  @Post('requests/:id/cancel')
  @HttpCode(200)
  @RequirePermissions('requests.write')
  cancel(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.requests.cancel(a, i, r.ip);
  }
  @Post('requests/:id/approve')
  @HttpCode(200)
  @RequirePermissions('requests.approve')
  approve(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.requests.decide(a, i, 'approve', decisionSchema.parse(b ?? {}).note, r.ip);
  }
  @Post('requests/:id/reject')
  @HttpCode(200)
  @RequirePermissions('requests.approve')
  reject(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.requests.decide(a, i, 'reject', decisionSchema.parse(b ?? {}).note, r.ip);
  }

  @Get('approval-flows')
  @RequirePermissions('rules.write')
  flows() {
    return this.requests.listFlows();
  }
  @Post('approval-flows')
  @RequirePermissions('rules.write')
  createFlow(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.requests.saveFlow(a, null, flowSchema.parse(b), r.ip);
  }
  @Put('approval-flows/:id')
  @RequirePermissions('rules.write')
  updateFlow(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.requests.saveFlow(a, i, flowSchema.parse(b), r.ip);
  }
}
