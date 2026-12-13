import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
import { dateStr } from '../common/http.js';
import { sendXlsx } from '../common/xlsx.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { RosterService } from './roster.service.js';

const listQuery = z.object({
  from: dateStr,
  to: dateStr,
  siteId: z.string().length(36).optional(),
  employeeId: z.string().length(36).optional(),
});
const monthQuery = z.object({
  siteId: z.string().length(36),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM'),
});
const coverageQuery = z.object({
  from: dateStr,
  to: dateStr,
  q: z.string().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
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
  /** Độ phủ định biên theo mục tiêu × ngày × ca, cho màn "Theo mục tiêu" của Lịch trực. */
  @Get('coverage')
  @RequirePermissions('roster.read')
  coverage(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.roster.coverage(a, coverageQuery.parse(q));
  }
  @Get('month-export')
  @RequirePermissions('roster.read')
  async exportMonth(@Auth() a: AuthContext, @Query() q: unknown, @Res({ passthrough: true }) res: Response) {
    const p = monthQuery.parse(q);
    const buf = await this.roster.exportMonth(a, p.siteId, p.month);
    return new StreamableFile(sendXlsx(res, `lich-ca-${p.month}.xlsx`, buf));
  }
  /** Thân là file .xlsx thô (Content-Type xlsx). `commit=1` để ghi, mặc định chỉ xem trước. */
  @Post('month-import')
  @HttpCode(200)
  @RequirePermissions('roster.write')
  importMonth(@Auth() a: AuthContext, @Query() q: unknown, @Body() body: unknown, @Req() r: AuthedRequest) {
    const p = monthQuery.extend({ commit: z.enum(['0', '1']).default('0') }).parse(q);
    if (!Buffer.isBuffer(body) || body.length === 0) throw new BadRequestException('Thiếu file .xlsx');
    return this.roster.importMonth(a, p.siteId, p.month, body, p.commit === '1', r.ip);
  }
  /** Tạo lịch tháng từ lịch 4 tuần trước. `commit=1` để ghi, mặc định chỉ xem trước. */
  @Post('month-copy')
  @HttpCode(200)
  @RequirePermissions('roster.write')
  copyMonth(@Auth() a: AuthContext, @Query() q: unknown, @Req() r: AuthedRequest) {
    const p = monthQuery.extend({ commit: z.enum(['0', '1']).default('0') }).parse(q);
    return this.roster.copyFromPrevious(a, p.siteId, p.month, p.commit === '1', r.ip);
  }
  /** Bản nháp tự xếp ca theo định biên; không ghi gì, web hiển thị để sửa rồi lưu qua POST /roster. */
  @Post('month-autofill')
  @HttpCode(200)
  @RequirePermissions('roster.write')
  autofill(@Auth() a: AuthContext, @Query() q: unknown) {
    const p = monthQuery.parse(q);
    return this.roster.autofillDraft(a, p.siteId, p.month);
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
