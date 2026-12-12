import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { ReceivablesService } from './receivables.service.js';
import { ExcludeTestData } from '../test-sites/exclude-test.js';

const id36 = z.string().length(36);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const amount = z.number().int().min(0).max(1e13);
const listQuery = z.object({
  month: z.string().optional(),
  contractId: id36.optional(),
  customerId: id36.optional(),
  status: z.enum(['unpaid', 'partial', 'paid', 'overdue']).optional(),
});
const body = z.object({
  amendmentId: id36.nullable().optional(),
  periodFrom: day,
  periodTo: day,
  amount,
  note: z.string().max(300).nullable().optional(),
});
const create = body.extend({ contractId: id36 });
const receipt = z.object({
  amount: amount.refine((n) => n > 0, 'Số tiền phải lớn hơn 0'),
  receivedOn: day,
  voucherNo: z.string().max(64).nullable().optional(),
  note: z.string().max(300).nullable().optional(),
});

/** Lịch phải thu theo tháng và phiếu thu. Đọc: `contracts.read`; ghi: `contracts.write`. */
@ExcludeTestData()
@Controller('receivables')
export class ReceivablesController {
  constructor(private readonly svc: ReceivablesService) {}

  @Get()
  @RequirePermissions('contracts.read')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.list(a, listQuery.parse(q));
  }
  @Get('aging')
  @RequirePermissions('contracts.read')
  aging(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.aging(a, z.object({ customerId: id36.optional() }).parse(q));
  }
  @Post('generate')
  @HttpCode(200)
  @RequirePermissions('contracts.write')
  generate(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.generate(a, z.object({ month: z.string(), contractId: id36.optional() }).parse(b), r.ip);
  }
  @Get(':id')
  @RequirePermissions('contracts.read')
  get(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.svc.get(a, id);
  }
  @Post()
  @HttpCode(200)
  @RequirePermissions('contracts.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.create(a, create.parse(b), r.ip);
  }
  @Put(':id')
  @RequirePermissions('contracts.write')
  update(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.update(a, id, body.parse(b), r.ip);
  }
  @Delete(':id')
  @RequirePermissions('contracts.write')
  remove(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.svc.remove(a, id, r.ip);
  }
  @Post(':id/receipts')
  @HttpCode(200)
  @RequirePermissions('contracts.write')
  addReceipt(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.addReceipt(a, id, receipt.parse(b), r.ip);
  }
  @Delete(':id/receipts/:receiptId')
  @RequirePermissions('contracts.write')
  removeReceipt(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Param('receiptId') receiptId: string,
    @Req() r: AuthedRequest,
  ) {
    return this.svc.removeReceipt(a, id, receiptId, r.ip);
  }
}
