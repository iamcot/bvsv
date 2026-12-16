import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { SitesService } from './sites.service.js';

/** Mã do người quản lý đặt: chữ không dấu, số, gạch ngang, gạch dưới, dấu chấm; không khoảng trắng. */
export const codeSchema = z
  .string()
  .trim()
  .min(1, 'Nhập mã')
  .max(32, 'Mã tối đa 32 ký tự')
  .regex(/^[A-Za-z0-9._-]+$/, 'Mã chỉ gồm chữ không dấu, số và dấu - _ . (không khoảng trắng)');
const bool = z.enum(['true', 'false']).transform((v) => v === 'true');
const customerQuery = pageSchema.extend({
  q: z.string().max(100).optional(),
  /** Chỉ khách chưa có MST (kèm `hasContract` = chỉ khách đã có hợp đồng). */
  missingTax: bool.optional(),
  hasContract: bool.optional(),
});
const taxCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{10}(-\d{3})?$/, 'MST gồm 10 số (đơn vị phụ thuộc: 10 số-3 số)');
const siteQuery = pageSchema.extend({
  q: z.string().max(100).optional(),
  customerId: z.string().length(36).optional(),
  groupName: z.string().max(191).optional(),
  orgUnitId: z.string().length(36).optional(),
  isActive: bool.optional(),
  singleGuard: bool.optional(),
});
const customerCreate = z.object({
  /** Bỏ trống khi có MST: mã = MST. */
  code: codeSchema.optional(),
  taxCode: taxCodeSchema.nullable().optional(),
  name: z.string().min(1).max(191),
  shortName: z.string().trim().max(100).nullable().optional(),
  contact: z.record(z.string(), z.unknown()).optional(),
});
const customerUpdate = z.object({
  code: codeSchema.optional(),
  taxCode: taxCodeSchema.nullable().optional(),
  name: z.string().min(1).max(191).optional(),
  shortName: z.string().trim().max(100).nullable().optional(),
  contact: z.record(z.string(), z.unknown()).optional(),
});
const siteFields = {
  orgUnitId: z.string().length(36),
  name: z.string().min(1).max(191),
  address: z.string().max(255).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  radiusM: z.number().int().min(10).max(5000).optional(),
  isSingleGuard: z.boolean().optional(),
  plannedPosts: z.number().int().min(0).nullable().optional(),
  plannedGuards: z.number().int().min(0).nullable().optional(),
  groupName: z.string().max(191).nullable().optional(),
  customerBranchId: z.string().length(36).nullable().optional(),
};
const siteCreate = z.object({
  customerId: z.string().length(36),
  /** Bỏ trống: tự cấp mã theo luật đơn vị-nhóm khách-chi nhánh khách-số thứ tự. */
  code: codeSchema.optional(),
  ...siteFields,
});
const siteUpdate = z
  .object(siteFields)
  .partial()
  .extend({
    code: codeSchema.optional(),
    isActive: z.boolean().optional(),
    customerId: z.string().length(36).optional(),
  });
const postCreate = z.object({ name: z.string().min(1).max(100), sort: z.number().int().optional() });
const postUpdate = postCreate.partial();

@Controller()
export class SitesController {
  constructor(private readonly sites: SitesService) {}

  @Get('customers/list')
  @RequirePermissions('sites.read')
  customers(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.sites.listCustomers(a, customerQuery.parse(q));
  }
  @Get('customers/tax-lookup')
  @RequirePermissions('sites.read')
  taxLookup(@Query('taxCode') taxCode?: string) {
    return this.sites.lookupTaxCode(taxCodeSchema.parse(taxCode ?? ''));
  }
  @Post('customers')
  @RequirePermissions('sites.write')
  createCustomer(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.sites.createCustomer(a, customerCreate.parse(b), r.ip);
  }
  @Patch('customers/:id')
  @RequirePermissions('sites.write')
  updateCustomer(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.sites.updateCustomer(a, id, customerUpdate.parse(b), r.ip);
  }
  @Delete('customers/:id')
  @HttpCode(204)
  @RequirePermissions('sites.write')
  async deleteCustomer(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    await this.sites.deleteCustomer(a, id, r.ip);
  }
  @Get('customers/:id/groups')
  @RequirePermissions('sites.read')
  groups(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.sites.customerGroups(a, id);
  }

  @Get('sites')
  @RequirePermissions('sites.read')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.sites.listSites(a, siteQuery.parse(q));
  }
  @Get('sites/:id')
  @RequirePermissions('sites.read')
  get(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.sites.getSite(a, id);
  }
  @Post('sites')
  @RequirePermissions('sites.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.sites.createSite(a, siteCreate.parse(b), r.ip);
  }
  @Patch('sites/:id')
  @RequirePermissions('sites.write')
  update(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.sites.updateSite(a, id, siteUpdate.parse(b), r.ip);
  }

  @Get('sites/:id/qr')
  @RequirePermissions('sites.read')
  qr(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.sites.getQr(a, id);
  }
  @Post('sites/:id/qr/rotate')
  @HttpCode(200)
  @RequirePermissions('sites.write')
  rotateQr(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.sites.rotateQr(a, id, r.ip);
  }

  @Delete('sites/:id')
  @HttpCode(204)
  @RequirePermissions('sites.write')
  async deleteSite(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    await this.sites.deleteSite(a, id, r.ip);
  }

  @Get('sites/:id/force-delete')
  @RequirePermissions('sites.write')
  forceDeletePreview(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.sites.forceDeletePreview(a, id);
  }

  @Post('sites/:id/force-delete')
  @HttpCode(200)
  @RequirePermissions('sites.write')
  forceDelete(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    const { confirmCode } = z.object({ confirmCode: z.string().min(1).max(64) }).parse(b);
    return this.sites.forceDeleteSite(a, id, confirmCode, r.ip);
  }

  @Get('sites/:id/posts')
  @RequirePermissions('sites.read')
  posts(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.sites.listPosts(a, id);
  }
  @Post('sites/:id/posts')
  @RequirePermissions('sites.write')
  createPost(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.sites.createPost(a, id, postCreate.parse(b), r.ip);
  }
  @Patch('posts/:id')
  @RequirePermissions('sites.write')
  updatePost(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.sites.updatePost(a, id, postUpdate.parse(b), r.ip);
  }
  @Delete('posts/:id')
  @HttpCode(204)
  @RequirePermissions('sites.write')
  async deletePost(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    await this.sites.deletePost(a, id, r.ip);
  }
}
