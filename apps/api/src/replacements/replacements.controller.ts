import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr, pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { ReplacementsService } from './replacements.service.js';

const id = z.string().length(36);
const listQuery = pageSchema.extend({
  status: z.enum(['active', 'open', 'proposed', 'confirmed', 'covered', 'unfilled', 'cancelled']).optional(),
  siteId: id.optional(),
  from: dateStr.optional(),
  to: dateStr.optional(),
});
const createSchema = z.object({
  rosterEntryId: id,
  reason: z.enum(['leave', 'sick', 'absent', 'no_show', 'other']),
  note: z.string().trim().max(255).optional(),
});
const assignSchema = z.object({
  employeeId: id,
  exceptionApproved: z.boolean().optional(),
  exceptionReason: z.string().trim().min(5).max(255).optional(),
});
const closeSchema = z.object({
  status: z.enum(['unfilled', 'cancelled']),
  note: z.string().trim().max(255).optional(),
});
const candidatesQuery = z.object({
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

/** Quản lý ca thay thế (D11). Quyền `dispatch.write` (chọn người thay = điều động); phạm vi theo mục tiêu. */
@Controller('replacements')
@RequirePermissions('dispatch.write')
export class ReplacementsController {
  constructor(private readonly svc: ReplacementsService) {}

  @Get()
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.list(a, listQuery.parse(q));
  }

  @Post()
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.create(a, createSchema.parse(b), r.ip);
  }

  @Get(':id/candidates')
  candidates(@Auth() a: AuthContext, @Param('id') i: string, @Query() q: unknown) {
    return this.svc.candidates(a, i, candidatesQuery.parse(q));
  }

  @Post(':id/assign')
  assign(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.assign(a, i, assignSchema.parse(b), r.ip);
  }

  @Post(':id/confirm')
  confirm(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.svc.confirm(a, i, r.ip);
  }

  @Post(':id/close')
  close(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.close(a, i, closeSchema.parse(b), r.ip);
  }
}
