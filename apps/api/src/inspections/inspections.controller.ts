import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { z } from 'zod';
import { INSPECTION_CRITERIA } from '@bvsv/shared';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr, pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { readImageBody, type RawRes } from '../storage/image.js';
import { InspectionsService } from './inspections.service.js';

const id = z.string().length(36);
const key = z.string().max(255);
const createSchema = z.object({
  siteId: id,
  inspectDate: dateStr,
  kind: z.enum(['scheduled', 'surprise']).default('surprise'),
  note: z.string().trim().max(1000).optional(),
  items: z
    .array(
      z.object({
        criterionKey: z.string().max(40),
        passed: z.boolean().nullable(),
        note: z.string().trim().max(500).optional(),
        photoKey: key.optional(),
      }),
    )
    .min(1)
    .max(50),
  violations: z
    .array(
      z.object({
        description: z.string().trim().min(1).max(1000),
        severity: z.enum(['minor', 'major', 'critical']).default('minor'),
        photoKey: key.optional(),
        dueDate: dateStr.optional(),
      }),
    )
    .max(50)
    .default([]),
});
const listQuery = pageSchema.extend({
  siteId: id.optional(),
  from: dateStr.optional(),
  to: dateStr.optional(),
});
const violationQuery = pageSchema.extend({
  siteId: id.optional(),
  status: z.enum(['open', 'fixed', 'verified']).optional(),
  overdue: z.enum(['true']).optional(),
});
const fixSchema = z.object({ note: z.string().trim().min(1).max(1000) });

@Controller('inspections')
export class InspectionsController {
  constructor(private readonly svc: InspectionsService) {}

  @Get('criteria')
  @RequirePermissions('reports.read')
  criteria() {
    return INSPECTION_CRITERIA;
  }

  @Post('photo')
  @HttpCode(201)
  @RequirePermissions('roster.write')
  photo(@Auth() a: AuthContext, @Body() b: unknown) {
    return this.svc.uploadPhoto(a, readImageBody(b, 3 * 1024 * 1024));
  }

  @Get('photo/*key')
  @RequirePermissions('reports.read')
  async readPhoto(@Auth() a: AuthContext, @Param('key') k: string | string[], @Res() res: RawRes) {
    const f = await this.svc.readPhoto(a, Array.isArray(k) ? k.join('/') : k);
    if (!f) throw new NotFoundException();
    res.setHeader('Content-Type', f.contentType);
    res.end(f.data);
  }

  @Get('stale-sites')
  @RequirePermissions('reports.read')
  staleSites(@Auth() a: AuthContext) {
    return this.svc.staleSites(a);
  }
  @Get('violations')
  @RequirePermissions('reports.read')
  violations(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.listViolations(a, violationQuery.parse(q));
  }
  @Post('violations/:id/fix')
  @HttpCode(200)
  @RequirePermissions('roster.write')
  fix(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.fix(a, i, fixSchema.parse(b).note, r.ip);
  }
  @Post('violations/:id/verify')
  @HttpCode(200)
  @RequirePermissions('roster.write')
  verify(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.svc.verify(a, i, r.ip);
  }

  @Post()
  @RequirePermissions('roster.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.create(a, createSchema.parse(b), r.ip);
  }
  @Get()
  @RequirePermissions('reports.read')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.list(a, listQuery.parse(q));
  }
  @Get(':id')
  @RequirePermissions('reports.read')
  get(@Auth() a: AuthContext, @Param('id') i: string) {
    return this.svc.get(a, i);
  }
}
