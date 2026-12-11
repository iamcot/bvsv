import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions } from '../auth/auth.decorators.js';
import { dateStr } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { ReportsService } from './reports.service.js';

const id = z.string().length(36);
const summaryQuery = z.object({
  from: dateStr,
  to: dateStr,
  orgUnitId: id.optional(),
  siteId: id.optional(),
});

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /** Báo cáo tổng quan: tỷ lệ đủ người theo ngày, ca thủng, điều động, công theo chi nhánh (theo phạm vi quyền). */
  @Get('summary')
  @RequirePermissions('reports.read')
  summary(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.reports.summary(a, summaryQuery.parse(q));
  }
}
