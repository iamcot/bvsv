import {
  BadRequestException,
  Body,
  Controller,
  NotFoundException,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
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
import type { AuthContext } from '../scope/auth-context.service.js';
import { ContractReportsService, REPORT_TYPES, type ReportType } from './contract-reports.service.js';
import { ContractImportService } from './contract-import.service.js';
import { ContractsService } from './contracts.service.js';
import { sendXlsx } from '../common/xlsx.js';
import { ExcludeTestData } from '../test-sites/exclude-test.js';

const id36 = z.string().length(36);
const code = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[A-Za-z0-9._-]+$/, 'Mã chỉ gồm chữ không dấu, số và dấu - _ .');
const number = z.string().trim().min(1, 'Nhập số').max(64);

const line = z.object({
  siteId: id36,
  postId: id36.nullable().optional(),
  /** Bỏ trống thì lấy tên vị trí trong danh mục (serviceTypeId). */
  positionName: z.string().trim().min(1).max(100).optional(),
  serviceTypeId: id36,
  shiftTemplateId: id36.nullable().optional(),
  quantity: z.number().int().min(1).max(10_000),
  unitPrice: z.number().int().min(0).max(1_000_000_000_000),
  fromDate: dateStr.optional(),
  toDate: dateStr.nullable().optional(),
  note: z.string().max(255).nullable().optional(),
  fullByContract: z.boolean().optional(),
});
const header = {
  number,
  customerId: id36,
  customerBranchId: id36.nullable().optional(),
  orgUnitId: id36,
  ownerUserId: id36.nullable().optional(),
  signedOn: dateStr.nullable().optional(),
  startDate: dateStr,
  endDate: dateStr,
  vatPercent: z.number().min(0).max(100).optional(),
  serviceGroupId: id36.nullable().optional(),
  clientContact: z.record(z.string(), z.unknown()).nullable().optional(),
  note: z.string().max(1000).nullable().optional(),
};
const create = z.object({
  ...header,
  status: z.enum(['draft', 'active']).optional(),
  lines: z.array(line).max(500).optional(),
});
const update = z
  .object({ ...header, status: z.enum(['draft', 'active', 'terminated', 'cancelled']).optional() })
  .partial();
const amendment = z.object({
  number,
  kind: z.enum(['extend', 'change_quantity', 'change_price', 'add_site', 'remove_site']),
  effectiveFrom: dateStr,
  signedOn: dateStr.nullable().optional(),
  newEndDate: dateStr.nullable().optional(),
  note: z.string().max(1000).nullable().optional(),
  newLines: z.array(line).max(500).optional(),
  closeLineIds: z.array(id36).max(500).optional(),
});
const listQuery = pageSchema.extend({
  q: z.string().max(100).optional(),
  status: z.enum(['draft', 'active', 'expiring', 'expired', 'terminated', 'cancelled']).optional(),
  customerId: id36.optional(),
  orgUnitId: id36.optional(),
  expiringWithin: z.coerce.number().int().min(1).max(3650).optional(),
});
const branchCreate = z.object({
  customerId: id36,
  code,
  name: z.string().trim().min(1).max(191),
  kind: z.enum(['head_office', 'branch']).optional(),
  address: z.string().max(255).nullable().optional(),
});
const branchUpdate = branchCreate
  .omit({ customerId: true })
  .partial()
  .extend({ isActive: z.boolean().optional() });
const typeCreate = z.object({
  code,
  name: z.string().trim().min(1).max(100),
  hoursPerDay: z.number().int().min(1).max(24),
  schedule: z.enum(['all_days', 'workdays']).optional(),
  kind: z.enum(['group', 'position']).optional(),
});
const typeUpdate = typeCreate.partial().extend({ isActive: z.boolean().optional() });

const reportQuery = z.object({
  date: dateStr.optional(),
  from: dateStr.optional(),
  to: dateStr.optional(),
  withinDays: z.coerce.number().int().min(1).max(3650).optional(),
  customerId: id36.optional(),
  orgUnitId: id36.optional(),
  format: z.enum(['json', 'xlsx']).optional(),
});

@Controller()
export class ContractsController {
  constructor(
    private readonly contracts: ContractsService,
    private readonly reports: ContractReportsService,
    private readonly importer: ContractImportService,
  ) {}

  /** Báo cáo hợp đồng: expiring, by-customer, by-branch, all, guards, amendments. `format=xlsx` tải Excel. */
  @ExcludeTestData()
  @Get('contract-reports/:type')
  @RequirePermissions('contracts.read')
  async report(
    @Auth() a: AuthContext,
    @Param('type') type: string,
    @Query() q: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!(REPORT_TYPES as readonly string[]).includes(type))
      throw new NotFoundException('Báo cáo không tồn tại');
    const { format, ...rest } = reportQuery.parse(q);
    const r = await this.reports.run(a, type as ReportType, rest);
    if (format !== 'xlsx') return r;
    return new StreamableFile(
      sendXlsx(res, `bao-cao-hop-dong-${type}-${r.date}.xlsx`, await this.reports.toXlsx(r)),
    );
  }

  @Get('contracts/import-template')
  @RequirePermissions('contracts.write')
  async importTemplate(@Res({ passthrough: true }) res: Response) {
    return new StreamableFile(sendXlsx(res, 'mau-nhap-hop-dong.xlsx', await this.importer.template()));
  }
  /** Thân là file .xlsx thô. `commit=1` để ghi, mặc định chỉ xem trước. */
  @Post('contracts/import')
  @HttpCode(200)
  @RequirePermissions('contracts.write')
  importContracts(
    @Auth() a: AuthContext,
    @Query('commit') commit: string | undefined,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    if (!Buffer.isBuffer(body) || body.length === 0) throw new BadRequestException('Thiếu file .xlsx');
    return this.importer.run(a, body, commit === '1', r.ip);
  }

  @Get('contracts')
  @RequirePermissions('contracts.read')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.contracts.list(a, listQuery.parse(q));
  }
  @Get('contracts/:id')
  @RequirePermissions('contracts.read')
  get(@Auth() a: AuthContext, @Param('id') id: string, @Query('asOf') asOf?: string) {
    return this.contracts.get(a, id, asOf ? dateStr.parse(asOf) : undefined);
  }
  @Post('contracts')
  @RequirePermissions('contracts.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.contracts.create(a, create.parse(b), r.ip);
  }
  @Patch('contracts/:id')
  @RequirePermissions('contracts.write')
  update(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.contracts.update(a, id, update.parse(b), r.ip);
  }
  @Delete('contracts/:id')
  @HttpCode(204)
  @RequirePermissions('contracts.write')
  async remove(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    await this.contracts.remove(a, id, r.ip);
  }

  @Post('contracts/:id/lines')
  @RequirePermissions('contracts.write')
  addLine(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.contracts.addLine(a, id, line.parse(b), r.ip);
  }
  @Patch('contracts/:id/lines/:lineId')
  @RequirePermissions('contracts.write')
  updateLine(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Param('lineId') lineId: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.contracts.updateLine(a, id, lineId, line.partial().parse(b), r.ip);
  }
  @Delete('contracts/:id/lines/:lineId')
  @HttpCode(204)
  @RequirePermissions('contracts.write')
  async removeLine(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Param('lineId') lineId: string,
    @Req() r: AuthedRequest,
  ) {
    await this.contracts.removeLine(a, id, lineId, r.ip);
  }
  @Get('contracts/:id/sites/:siteId/remove-preview')
  @RequirePermissions('contracts.write')
  siteRemovalPreview(@Auth() a: AuthContext, @Param('id') id: string, @Param('siteId') siteId: string) {
    return this.contracts.siteRemovalPreview(a, id, siteId);
  }
  @Delete('contracts/:id/sites/:siteId')
  @RequirePermissions('contracts.write')
  removeSite(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Param('siteId') siteId: string,
    @Req() r: AuthedRequest,
  ) {
    return this.contracts.removeSite(a, id, siteId, r.ip);
  }
  @Post('contracts-sync-requirements')
  @RequirePermissions('contracts.write')
  @HttpCode(200)
  syncAll(@Auth() a: AuthContext, @Req() r: AuthedRequest) {
    return this.contracts.syncAllRequirements(a, r.ip);
  }
  @Post('contracts/:id/sync-requirements')
  @RequirePermissions('contracts.write')
  @HttpCode(200)
  sync(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.contracts.syncRequirements(a, id, r.ip);
  }
  @Get('contracts/:id/staffing')
  @RequirePermissions('contracts.read')
  staffing(@Auth() a: AuthContext, @Param('id') id: string, @Query('date') date?: string) {
    return this.contracts.staffing(a, id, date ? dateStr.parse(date) : undefined);
  }

  @Post('contracts/:id/amendments')
  @RequirePermissions('contracts.write')
  addAmendment(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.contracts.addAmendment(a, id, amendment.parse(b), r.ip);
  }

  @Get('customer-branches')
  @RequirePermissions('contracts.read')
  branches(@Auth() a: AuthContext, @Query('customerId') customerId?: string, @Query('q') q?: string) {
    return this.contracts.listBranches(a, { customerId, q });
  }
  @Post('customer-branches')
  @RequirePermissions('contracts.write')
  createBranch(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.contracts.createBranch(a, branchCreate.parse(b), r.ip);
  }
  @Patch('customer-branches/:id')
  @RequirePermissions('contracts.write')
  updateBranch(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.contracts.updateBranch(a, id, branchUpdate.parse(b), r.ip);
  }

  @Get('service-types')
  @RequirePermissions('contracts.read')
  serviceTypes() {
    return this.contracts.listServiceTypes();
  }
  @Post('service-types')
  @RequirePermissions('contracts.write')
  createType(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.contracts.createServiceType(a, typeCreate.parse(b), r.ip);
  }
  @Patch('service-types/:id')
  @RequirePermissions('contracts.write')
  updateType(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.contracts.updateServiceType(a, id, typeUpdate.parse(b), r.ip);
  }
  @Delete('service-types/:id')
  @HttpCode(204)
  @RequirePermissions('contracts.write')
  async deleteType(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    await this.contracts.deleteServiceType(a, id, r.ip);
  }
}
