import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr, pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { DispatchService } from './dispatch.service.js';

const id = z.string().length(36);
const createSchema = z
  .object({
    employeeId: id.optional(),
    qrToken: z.string().min(8).max(64).optional(),
    toSiteId: id,
    workDate: dateStr,
    shiftTemplateId: id,
    postId: id.optional(),
    reason: z.string().min(1).max(255),
  })
  .refine((v) => v.employeeId || v.qrToken, 'Cần employeeId hoặc qrToken');
const listQuery = pageSchema.extend({
  status: z.enum(['draft', 'active', 'cancelled']).optional(),
  view: z.enum(['incoming', 'outgoing', 'to_confirm']).optional(),
});

@Controller('dispatches')
export class DispatchController {
  constructor(private readonly dispatch: DispatchService) {}

  @Get()
  @RequirePermissions('dispatch.write')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.dispatch.list(a, listQuery.parse(q));
  }
  @Post()
  @RequirePermissions('dispatch.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.dispatch.create(a, createSchema.parse(b), r.ip);
  }
  @Post(':id/confirm')
  @HttpCode(200)
  @RequirePermissions('dispatch.write')
  confirm(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.dispatch.confirm(a, i, r.ip);
  }
  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions('dispatch.write')
  cancel(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.dispatch.cancel(a, i, r.ip);
  }
}
