import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr, pageSchema } from '../common/http.js';
import { sendXlsx } from '../common/xlsx.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { TimesheetService } from './timesheet.service.js';

const id = z.string().length(36);
const gridQuery = pageSchema.extend({
  from: dateStr,
  to: dateStr,
  orgUnitId: id.optional(),
  siteId: id.optional(),
  q: z.string().max(100).optional(),
  unlocked: z.enum(['1']).optional(),
});
const periodSchema = z.object({ orgUnitId: id, fromDate: dateStr, toDate: dateStr });

@Controller('timesheet')
export class TimesheetController {
  constructor(private readonly ts: TimesheetService) {}

  @Get()
  @RequirePermissions('timesheet.read')
  grid(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.ts.grid(a, gridQuery.parse({ pageSize: 50, ...(q as object) }));
  }
  /** Xuất bảng công ra Excel cho kế toán (cần quyền xuất bảng công). */
  @Get('export')
  @RequirePermissions('timesheet.export')
  async exportXlsx(
    @Auth() a: AuthContext,
    @Query() q: unknown,
    @Req() r: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const p = gridQuery.omit({ page: true, pageSize: true }).parse(q);
    const buf = await this.ts.exportXlsx(a, p, r.ip);
    return new StreamableFile(sendXlsx(res, `bang-cong-${p.from}_${p.to}.xlsx`, buf));
  }
  @Get('trail')
  @RequirePermissions('timesheet.read')
  trail(@Auth() a: AuthContext, @Query() q: unknown) {
    const p = z.object({ employeeId: id, workDate: dateStr }).parse(q);
    return this.ts.trail(a, p.employeeId, p.workDate);
  }

  @Get('periods')
  @RequirePermissions('timesheet.read')
  periods(@Auth() a: AuthContext) {
    return this.ts.listPeriods(a);
  }
  @Post('periods')
  @RequirePermissions('timesheet.close')
  createPeriod(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.ts.createPeriod(a, periodSchema.parse(b), r.ip);
  }
  @Get('periods/:id/blockers')
  @RequirePermissions('timesheet.close')
  blockers(@Auth() a: AuthContext, @Param('id') i: string) {
    return this.ts.blockersOf(a, i);
  }
  @Post('periods/:id/draft-close')
  @HttpCode(200)
  @RequirePermissions('timesheet.close')
  draftClose(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.ts.draftClose(a, i, r.ip);
  }
  @Post('periods/:id/reopen')
  @HttpCode(200)
  @RequirePermissions('timesheet.close')
  reopen(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.ts.reopen(a, i, r.ip);
  }
  @Post('periods/:id/close')
  @HttpCode(200)
  @RequirePermissions('timesheet.close')
  close(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.ts.close(a, i, r.ip);
  }
}
