import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { hasPermission, lockInputSchema, unlockDecisionSchema, unlockRequestSchema } from '@bvsv/shared';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { BookLockService } from './book-lock.service.js';

const noteBody = z.object({ note: z.string().trim().max(500).optional() });
const listQuery = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled', 'revoked', 'active']).optional(),
});

/** Khóa sổ dữ liệu (Quản trị hệ thống). Ai cũng xem được mốc khóa và xin mở khóa; đặt mốc và duyệt cần `books.lock`. */
@Controller('book-lock')
export class BookLockController {
  constructor(private readonly svc: BookLockService) {}

  @Get()
  state() {
    return this.svc.state();
  }
  @Put()
  @RequirePermissions('books.lock')
  setLock(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.setLock(a, lockInputSchema.parse(b), r.ip);
  }
  @Delete()
  @RequirePermissions('books.lock')
  clear(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.clearLock(a, noteBody.parse(b ?? {}).note, r.ip);
  }

  @Get('requests')
  requests(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.listRequests(a, hasPermission(a.permissions, 'books.lock'), listQuery.parse(q).status);
  }
  @Post('requests')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.createRequest(a, unlockRequestSchema.parse(b), r.ip);
  }
  @Post('requests/:id/cancel')
  @HttpCode(200)
  cancel(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.svc.cancelRequest(a, id, r.ip);
  }
  @Post('requests/:id/decide')
  @HttpCode(200)
  @RequirePermissions('books.lock')
  decide(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.decide(a, id, unlockDecisionSchema.parse(b), r.ip);
  }
  @Post('requests/:id/revoke')
  @HttpCode(200)
  @RequirePermissions('books.lock')
  revoke(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.svc.revoke(a, id, r.ip);
  }
}
