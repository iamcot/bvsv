import { Body, Controller, Get, Param, Put, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { StandardsService } from './standards.service.js';

const n = (min: number, max: number) => z.number().int().min(min).max(max).nullable().optional();
const schema = z.object({
  minAge: n(16, 80),
  maxAge: n(16, 80),
  minHeightCm: n(100, 250),
  minExperienceMonths: n(0, 600),
  requiredCertTypeIds: z.array(z.string().length(36)).max(30).optional(),
  note: z.string().trim().max(500).nullable().optional(),
  enforcement: z.enum(['block', 'warn']).optional(),
});

@Controller('sites')
export class StandardsController {
  constructor(private readonly standards: StandardsService) {}

  @Get(':id/standards')
  @RequirePermissions('sites.read')
  get(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.standards.get(a, id);
  }

  @Put(':id/standards')
  @RequirePermissions('sites.write')
  put(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.standards.put(a, id, schema.parse(b), r.ip);
  }
}
