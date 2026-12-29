import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { AcceptanceService, monthOf } from './acceptance.service.js';

const id36 = z.string().length(36);
const listQuery = z.object({
  month: z.string(),
  status: z.enum(['none', 'draft', 'approved', 'confirmed', 'sent']).optional(),
  contractId: id36.optional(),
  customerId: id36.optional(),
});
const prepare = z.object({ contractId: id36, siteId: id36, month: z.string().transform(monthOf) });

/** Nghiệm thu theo giờ. Đọc: `contracts.read`; lập, duyệt, xác nhận, chuyển kế toán: `contracts.write`. */
@Controller('acceptances')
export class AcceptanceController {
  constructor(private readonly svc: AcceptanceService) {}

  @Get()
  @RequirePermissions('contracts.read')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.list(a, listQuery.parse(q));
  }
  @Post()
  @HttpCode(200)
  @RequirePermissions('contracts.write')
  prepare(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.prepare(a, prepare.parse(b), r.ip);
  }
  @Get(':id')
  @RequirePermissions('contracts.read')
  get(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.svc.get(a, id);
  }
  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermissions('contracts.write')
  approve(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    const note = z.object({ note: z.string().max(500).nullable().optional() }).parse(b ?? {}).note;
    return this.svc.approve(a, id, note, r.ip);
  }
  @Post(':id/reopen')
  @HttpCode(200)
  @RequirePermissions('contracts.write')
  reopen(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.svc.reopen(a, id, r.ip);
  }
  /** Thân là file thô: ảnh JPEG/PNG (3 MB) hoặc PDF (30 MB); tên file ở `?name=`. */
  @Post(':id/proof')
  @HttpCode(200)
  @RequirePermissions('contracts.write')
  proofUpload(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Query('name') name: string | undefined,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    const ct = String(r.headers['content-type'] ?? '');
    return this.svc.uploadProof(a, id, body, ct, name?.trim() || 'bien-ban-da-ky', r.ip);
  }
  @Get(':id/proof')
  @RequirePermissions('contracts.read')
  async proof(@Auth() a: AuthContext, @Param('id') id: string, @Res() res: Response) {
    const f = await this.svc.proof(a, id);
    res.setHeader('Content-Type', f.contentType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.name)}"`);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.end(f.data);
  }
  @Post(':id/confirm')
  @HttpCode(200)
  @RequirePermissions('contracts.write')
  confirm(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.svc.confirm(a, id, r.ip);
  }
  @Post(':id/send')
  @HttpCode(200)
  @RequirePermissions('contracts.write')
  send(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.svc.send(a, id, r.ip);
  }
}
