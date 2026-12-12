import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr, pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { HandoversService } from './handovers.service.js';

const id = z.string().length(36);
const note = z.string().trim().max(1000).optional();
const createSchema = z.object({
  siteId: id,
  postId: id.optional(),
  workDate: dateStr,
  fromShiftTemplateId: id,
  toShiftTemplateId: id,
  headcountOut: z.number().int().min(0).max(1000),
  headcountIn: z.number().int().min(0).max(1000),
  equipmentNote: note,
  incidentNote: note,
  summary: note,
});
const listQuery = pageSchema.extend({
  siteId: id.optional(),
  from: dateStr.optional(),
  to: dateStr.optional(),
  status: z.enum(['draft', 'confirmed']).optional(),
});

@Controller('handovers')
export class HandoversController {
  constructor(private readonly handovers: HandoversService) {}

  @Post()
  @RequirePermissions('attendance.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.handovers.create(a, createSchema.parse(b), r.ip);
  }
  @Get()
  @RequirePermissions('roster.read')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.handovers.list(a, listQuery.parse(q));
  }
  @Get(':id')
  @RequirePermissions('roster.read')
  get(@Auth() a: AuthContext, @Param('id') i: string) {
    return this.handovers.get(a, i);
  }
  @Post(':id/confirm')
  @HttpCode(200)
  @RequirePermissions('roster.read')
  confirm(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.handovers.confirm(a, i, r.ip);
  }
}
