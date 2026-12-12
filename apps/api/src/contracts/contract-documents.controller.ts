import { Controller, Delete, Get, HttpCode, Param, Post, Query, Req, Res, Body } from '@nestjs/common';
import type { Response } from 'express';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { ContractDocumentsService } from './contract-documents.service.js';

/** Tài liệu đính kèm hợp đồng. Xem: `contracts.read`; tải lên, gỡ: `contracts.write`. */
@Controller('contracts/:id/documents')
export class ContractDocumentsController {
  constructor(private readonly svc: ContractDocumentsService) {}

  @Get()
  @RequirePermissions('contracts.read')
  list(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.svc.list(a, id);
  }
  /** Thân là file thô (PDF/ảnh); tên file ở `?name=`, ghi chú ở `?note=`. */
  @Post()
  @HttpCode(200)
  @RequirePermissions('contracts.write')
  upload(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Query('name') name: string | undefined,
    @Query('note') note: string | undefined,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    const ct = String(r.headers['content-type'] ?? '');
    return this.svc.upload(
      a,
      id,
      body,
      ct,
      name?.trim() || 'tai-lieu',
      note?.trim().slice(0, 300) || null,
      r.ip,
    );
  }
  @Get(':docId')
  @RequirePermissions('contracts.read')
  async download(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Param('docId') docId: string,
    @Res() res: Response,
  ) {
    const f = await this.svc.download(a, id, docId);
    res.setHeader('Content-Type', f.contentType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.name)}"`);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.end(f.data);
  }
  @Delete(':docId')
  @RequirePermissions('contracts.write')
  remove(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Param('docId') docId: string,
    @Req() r: AuthedRequest,
  ) {
    return this.svc.remove(a, id, docId, r.ip);
  }
}
