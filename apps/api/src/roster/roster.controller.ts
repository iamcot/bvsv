import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { RosterService } from './roster.service.js';

const listQuery = z.object({
  from: dateStr,
  to: dateStr,
  siteId: z.string().length(36).optional(),
  employeeId: z.string().length(36).optional(),
});
const createSchema = z.object({
  entries: z
    .array(
      z.object({
        workDate: dateStr,
        siteId: z.string().length(36),
        postId: z.string().length(36).optional(),
        shiftTemplateId: z.string().length(36),
        employeeId: z.string().length(36),
      }),
    )
    .min(1)
    .max(500),
});

@Controller('roster')
export class RosterController {
  constructor(private readonly roster: RosterService) {}

  @Get()
  @RequirePermissions('roster.read')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.roster.list(a, listQuery.parse(q));
  }
  @Post()
  @RequirePermissions('roster.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.roster.create(a, createSchema.parse(b).entries, r.ip);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('roster.write')
  async cancel(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest): Promise<void> {
    await this.roster.cancel(a, id, r.ip);
  }
}
