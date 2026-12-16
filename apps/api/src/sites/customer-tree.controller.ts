import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { CustomerTreeDeleteService, type DeleteKind } from './customer-tree-delete.service.js';
import { CustomerTreeService } from './customer-tree.service.js';

const groupBody = z.object({
  name: z.string().trim().min(1).max(191),
  /** 3 chữ cái trong mã mục tiêu (vd. VTB); null = xóa. */
  shortCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Mã ngắn gồm đúng 3 chữ cái không dấu')
    .nullable()
    .optional(),
});
const kindParam = z.enum(['group', 'customer', 'branch', 'site']);
const deleteBody = z.object({ confirm: z.string().max(191) });
const moveBody = z.object({
  kind: z.enum(['site', 'branch', 'customer']),
  ids: z.array(z.string().length(36)).min(1).max(500),
  to: z.string().max(60).nullable(),
});

@Controller()
export class CustomerTreeController {
  constructor(
    private readonly tree: CustomerTreeService,
    private readonly del: CustomerTreeDeleteService,
  ) {}

  @Get('customer-tree')
  @RequirePermissions('sites.read')
  get(@Auth() a: AuthContext) {
    return this.tree.tree(a);
  }
  @Post('customer-groups')
  @RequirePermissions('sites.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.tree.createGroup(a, groupBody.parse(b), r.ip);
  }
  @Patch('customer-groups/:id')
  @RequirePermissions('sites.write')
  rename(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.tree.renameGroup(a, id, groupBody.parse(b), r.ip);
  }
  @Delete('customer-groups/:id')
  @HttpCode(204)
  @RequirePermissions('sites.write')
  async remove(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    await this.tree.deleteGroup(a, id, r.ip);
  }
  @Delete('customer-tree/branches/:id')
  @HttpCode(204)
  @RequirePermissions('sites.write')
  async removeBranch(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    await this.tree.deleteBranch(a, id, r.ip);
  }
  @Post('customer-tree/move')
  @RequirePermissions('sites.write')
  move(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.tree.move(a, moveBody.parse(b), r.ip);
  }
  /** Xem trước xóa node kèm dữ liệu con (admin): số lượng, hợp đồng liên kết, lý do chặn. */
  @Get('customer-tree/:kind/:id/delete-preview')
  @RequirePermissions('sites.write')
  deletePreview(@Auth() a: AuthContext, @Param('kind') kind: string, @Param('id') id: string) {
    return this.del.preview(a, kindParam.parse(kind) as DeleteKind, id);
  }
  @Post('customer-tree/:kind/:id/delete')
  @HttpCode(200)
  @RequirePermissions('sites.write')
  deleteNode(
    @Auth() a: AuthContext,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.del.remove(a, kindParam.parse(kind) as DeleteKind, id, deleteBody.parse(b).confirm, r.ip);
  }
}
