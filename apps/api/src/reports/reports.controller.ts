import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions } from '../auth/auth.decorators.js';
import { dateStr } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { ExtraReportsService } from './extra-reports.service.js';
import { ReportsService } from './reports.service.js';
import { ExcludeTestData } from '../test-sites/exclude-test.js';

const id = z.string().length(36);
const summaryQuery = z.object({
  from: dateStr,
  to: dateStr,
  orgUnitId: id.optional(),
  siteId: id.optional(),
});

const filters = { orgUnitId: id.optional(), customerId: id.optional(), siteId: id.optional() };
const staffingQuery = z.object({ date: dateStr, ...filters });
const rangeQuery = z.object({ from: dateStr, to: dateStr, ...filters });
const workforceQuery = z.object({ from: dateStr, to: dateStr, orgUnitId: id.optional() });
const violationsQuery = rangeQuery.extend({
  kind: z
    .enum([
      'late',
      'early',
      'absent',
      'missing_in',
      'missing_out',
      'double_checkin',
      'out_of_geofence',
      'officer_manual_heavy',
      'abandon_suspect',
    ])
    .optional(),
});

@ExcludeTestData()
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly extra: ExtraReportsService,
  ) {}

  /** Báo cáo tổng quan: tỷ lệ đủ người theo ngày, ca thủng, điều động, công theo chi nhánh (theo phạm vi quyền). */
  @Get('summary')
  @RequirePermissions('reports.read')
  summary(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.reports.summary(a, summaryQuery.parse(q));
  }

  /** KPI theo chi nhánh: đủ quân số, đúng giờ, sự cố, khiếu nại (sự cố/khiếu nại `null` khi chưa có dữ liệu). */
  /** Giải trình KPI của chi nhánh theo tháng (người xem báo cáo, trong phạm vi chi nhánh). */
  @Put('kpi/explanation')
  @RequirePermissions('reports.read')
  kpiExplanation(@Auth() a: AuthContext, @Body() b: unknown) {
    return this.reports.saveExplanation(
      a,
      z.object({ orgUnitId: z.string().length(36), month: z.string(), text: z.string().max(2000) }).parse(b),
    );
  }
  @Get('kpi')
  @RequirePermissions('reports.read')
  kpi(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.reports.kpi(a, summaryQuery.parse(q));
  }

  /** Quân số thiếu/thừa theo vị trí × ca của một ngày (dựa lịch ca, kể cả ngày tương lai/quá khứ). */
  @Get('staffing')
  staffing(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.extra.staffing(a, staffingQuery.parse(q));
  }
  /** Nhân sự tăng cường (điều động đến mục tiêu) theo kỳ. */
  @Get('reinforcements')
  reinforcements(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.extra.reinforcements(a, rangeQuery.parse(q));
  }
  /** Biến động nhân sự: vào làm, nghỉ việc (theo lý do), chuyển mục tiêu. */
  @Get('workforce-changes')
  workforce(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.extra.workforceChanges(a, workforceQuery.parse(q));
  }
  /** Vi phạm: đi muộn, về sớm, vắng, thiếu chấm, cùng cảnh báo chấm trùng/ngoài vùng/chọn tay nhiều/nghi bỏ việc. */
  @Get('violations')
  violations(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.extra.violations(a, violationsQuery.parse(q));
  }
}
