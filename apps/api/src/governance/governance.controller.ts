import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { rulesSchema } from '@bvsv/shared';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { DelegationsService } from './delegations.service.js';
import { LogsService } from './logs.service.js';
import { RulesService } from './rules.service.js';

const iso = z.coerce.date();
const createDelegation = z.object({
  toUsername: z.string().trim().min(1).max(64),
  fromAt: iso.optional(),
  toAt: iso,
  reason: z.string().trim().max(255).optional(),
  fromUserId: z.string().length(36).optional(),
});
const delegationQuery = pageSchema.extend({ status: z.enum(['upcoming', 'active', 'ended']).optional() });
const logQuery = pageSchema.extend({
  from: iso.optional(),
  to: iso.optional(),
  userId: z.string().length(36).optional(),
  entity: z.string().max(64).optional(),
  action: z.string().max(64).optional(),
});

@Controller()
export class GovernanceController {
  constructor(
    private readonly rules: RulesService,
    private readonly delegations: DelegationsService,
    private readonly logs: LogsService,
  ) {}

  @Get('rules')
  @RequirePermissions('rules.write')
  getRules() {
    return this.rules.get();
  }
  @Put('rules')
  @RequirePermissions('rules.write')
  putRules(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.rules.update(a, rulesSchema.parse(b), r.ip);
  }

  @Get('delegations')
  @RequirePermissions('delegations.write')
  listDelegations(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.delegations.list(a, delegationQuery.parse(q));
  }
  @Post('delegations')
  @RequirePermissions('delegations.write')
  createDelegation(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.delegations.create(a, createDelegation.parse(b), r.ip);
  }
  @Delete('delegations/:id')
  @HttpCode(200)
  @RequirePermissions('delegations.write')
  revokeDelegation(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.delegations.revoke(a, id, r.ip);
  }

  @Get('audit-logs')
  @RequirePermissions('audit.read')
  changes(@Query() q: unknown) {
    return this.logs.changes(logQuery.parse(q));
  }
  @Post('audit-logs/verify')
  @HttpCode(200)
  @RequirePermissions('audit.read')
  verify() {
    return this.logs.verify();
  }
  @Get('access-logs')
  @RequirePermissions('audit.read')
  accesses(@Query() q: unknown) {
    return this.logs.accesses(logQuery.parse(q));
  }
}
