import { Body, Controller, Get, Param, Put, Query, Req } from '@nestjs/common';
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

const overviewQuery = z.object({
  customerId: z.string().length(36).optional(),
  unitId: z.string().length(36).optional(),
  configured: z.enum(['0', '1']).optional(),
  onlyUnmet: z.enum(['0', '1']).optional(),
});

@Controller('sites')
export class StandardsController {
  constructor(private readonly standards: StandardsService) {}

  /** Trang tổng hợp tiêu chuẩn theo mục tiêu (D9). Khai báo trước `:id/standards`. */
  @Get('standards/overview')
  @RequirePermissions('sites.read')
  overview(@Auth() a: AuthContext, @Query() q: unknown) {
    const p = overviewQuery.parse(q);
    return this.standards.overview(a, {
      customerId: p.customerId,
      unitId: p.unitId,
      configured: p.configured === '1',
      onlyUnmet: p.onlyUnmet === '1',
    });
  }

  @Get('standards/default')
  @RequirePermissions('sites.read')
  getDefault() {
    return this.standards.getDefault();
  }

  @Put('standards/default')
  @RequirePermissions('sites.write')
  putDefault(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.standards.putDefault(a, schema.parse(b), r.ip);
  }

  @Get(':id/standards/unmet')
  @RequirePermissions('sites.read')
  unmet(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.standards.unmetStaff(a, id);
  }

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
