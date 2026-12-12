import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { z } from 'zod';
import { dispatchLetterSettingsSchema } from '@bvsv/shared';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr, pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { readImageBody, type RawRes } from '../storage/image.js';
import { DispatchService } from './dispatch.service.js';
import { DispatchLetterService } from './letter.service.js';
import { StandardsService } from './standards.service.js';

const id = z.string().length(36);
const createSchema = z
  .object({
    employeeId: id.optional(),
    qrToken: z.string().min(8).max(64).optional(),
    toSiteId: id,
    workDate: dateStr,
    shiftTemplateId: id,
    postId: id.optional(),
    reason: z.string().min(1).max(255),
    replacesEmployeeId: id.optional(),
    exceptionApproved: z.boolean().optional(),
    exceptionReason: z.string().trim().min(5).max(255).optional(),
  })
  .refine((v) => v.employeeId || v.qrToken, 'Cần employeeId hoặc qrToken');
const listQuery = pageSchema.extend({
  status: z.enum(['draft', 'active', 'cancelled']).optional(),
  view: z.enum(['incoming', 'outgoing', 'to_confirm']).optional(),
  from: dateStr.optional(),
  to: dateStr.optional(),
  siteId: id.optional(),
});

const candidatesQuery = z.object({
  toSiteId: id,
  workDate: dateStr,
  shiftTemplateId: id.optional(),
  unitId: id.optional(),
  q: z.string().trim().max(100).optional(),
  radiusKm: z.coerce.number().int().min(1).max(300).optional(),
  onlyFree: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});
const settingsSchema = dispatchLetterSettingsSchema.omit({ logoKey: true });

@Controller('dispatches')
export class DispatchController {
  constructor(
    private readonly dispatch: DispatchService,
    private readonly letters: DispatchLetterService,
    private readonly standards: StandardsService,
  ) {}

  /** Kiểm tra nhân viên có đạt tiêu chuẩn khách hàng của mục tiêu nhận không (trước khi điều động). */
  @Get('check')
  @RequirePermissions('dispatch.write')
  check(@Query() q: unknown) {
    const p = z
      .object({ employeeId: id, siteId: id, from: dateStr.optional(), to: dateStr.optional() })
      .parse(q);
    return this.standards.check(p.employeeId, p.siteId, p.from);
  }

  /** Gợi ý người điều động: rảnh, gần mục tiêu (bán kính km), cùng chi nhánh/miền. Khai báo trước `:id`. */
  @Get('candidates')
  @RequirePermissions('dispatch.write')
  candidates(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.dispatch.candidates(a, candidatesQuery.parse(q));
  }

  // ---- Cấu hình mẫu lệnh (khai báo trước `:id`) -----------------------
  @Get('letter-settings')
  @RequirePermissions('dispatch.write')
  letterSettings() {
    return this.letters.settings();
  }
  @Put('letter-settings')
  @RequirePermissions('rules.write')
  saveLetterSettings(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.letters.saveSettings(a, settingsSchema.parse(b), r.ip);
  }
  /** Logo đầu lệnh: thân thô image/png|jpeg, tối đa 1 MB. */
  @Post('letter-settings/logo')
  @RequirePermissions('rules.write')
  saveLogo(@Auth() a: AuthContext, @Body() body: unknown, @Req() r: AuthedRequest) {
    return this.letters.saveLogo(a, readImageBody(body, 1024 * 1024), r.ip);
  }
  @Delete('letter-settings/logo')
  @RequirePermissions('rules.write')
  removeLogo(@Auth() a: AuthContext, @Req() r: AuthedRequest) {
    return this.letters.removeLogo(a, r.ip);
  }
  @Get('letter-settings/logo')
  @RequirePermissions('dispatch.write')
  async logo(@Res() res: RawRes) {
    const f = await this.letters.logo();
    if (!f) throw new NotFoundException('Chưa có logo');
    res.setHeader('Content-Type', f.contentType);
    res.end(f.data);
  }

  // ---- Lệnh điều động: xem, PDF, ảnh nhân sự ---------------------------
  @Get(':id/letter')
  @RequirePermissions('dispatch.write')
  async letter(@Auth() a: AuthContext, @Param('id') i: string) {
    const { photoKey: _k, ...v } = await this.letters.data(a, i);
    return v;
  }
  @Get(':id/letter.pdf')
  @RequirePermissions('dispatch.write')
  async letterPdf(@Auth() a: AuthContext, @Param('id') i: string, @Res() res: RawRes) {
    const { pdf, filename } = await this.letters.pdf(a, i);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="dispatch.pdf"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.end(pdf);
  }
  @Get(':id/photo')
  @RequirePermissions('dispatch.write')
  async photo(@Auth() a: AuthContext, @Param('id') i: string, @Res() res: RawRes) {
    const f = await this.letters.photo(a, i);
    if (!f) throw new NotFoundException('Chưa có ảnh');
    res.setHeader('Content-Type', f.contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.end(f.data);
  }
  /** Sửa người được thay (in trong lệnh). */
  @Patch(':id')
  @RequirePermissions('dispatch.write')
  update(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    const v = z.object({ replacesEmployeeId: id.nullable() }).parse(b);
    return this.dispatch.setReplaces(a, i, v.replacesEmployeeId, r.ip);
  }

  @Get()
  @RequirePermissions('dispatch.write')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.dispatch.list(a, listQuery.parse(q));
  }
  @Post()
  @RequirePermissions('dispatch.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.dispatch.create(a, createSchema.parse(b), r.ip);
  }
  @Post(':id/confirm')
  @HttpCode(200)
  @RequirePermissions('dispatch.write')
  confirm(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.dispatch.confirm(a, i, r.ip);
  }
  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions('dispatch.write')
  cancel(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.dispatch.cancel(a, i, r.ip);
  }
}
