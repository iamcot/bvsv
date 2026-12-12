import { Controller, Get, NotFoundException, Param, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Auth, RequirePermissions } from '../auth/auth.decorators.js';
import { sendXlsx } from '../common/xlsx.js';
import { dateStr } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { tableToXlsx } from './report-tables.js';
import { ReportTablesService } from './report-tables.service.js';
import { ExcludeTestData } from '../test-sites/exclude-test.js';

const id = z.string().length(36);
const query = z.object({
  from: dateStr,
  to: dateStr,
  orgUnitId: id.optional(),
  customerId: id.optional(),
  siteId: id.optional(),
  compare: z.enum(['0', '1']).optional(),
  format: z.enum(['json', 'xlsx']).optional(),
});

@ExcludeTestData()
@Controller('report-tables')
export class ReportTablesController {
  constructor(private readonly tables: ReportTablesService) {}

  /** Danh mục báo cáo dạng bảng, kèm các mục "Sắp có". */
  @Get()
  @RequirePermissions('reports.read')
  catalog() {
    return this.tables.catalog();
  }

  /** Một báo cáo. `compare=1` thêm kỳ liền trước; `format=xlsx` tải Excel. */
  @Get(':type')
  @RequirePermissions('reports.read')
  async run(
    @Auth() a: AuthContext,
    @Param('type') type: string,
    @Query() q: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!this.tables.defs[type]) throw new NotFoundException('Báo cáo không tồn tại');
    const { format, compare, ...rest } = query.parse(q);
    const r = await this.tables.run(a, type, { ...rest, compare: compare === '1' });
    if (format !== 'xlsx') return r;
    return new StreamableFile(sendXlsx(res, `bao-cao-${type}-${r.from}_${r.to}.xlsx`, await tableToXlsx(r)));
  }
}
