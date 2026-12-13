import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { CustomerTreeService } from './customer-tree.service.js';

const groupBody = z.object({ name: z.string().trim().min(1).max(191) });
const moveBody = z.object({
  kind: z.enum(['site', 'branch', 'customer']),
  ids: z.array(z.string().length(36)).min(1).max(500),
  to: z.string().max(60).nullable(),
});

@Controller()
export class CustomerTreeController {
  constructor(private readonly tree: CustomerTreeService) {}

  @Get('customer-tree')
  @RequirePermissions('sites.read')
  get(@Auth() a: AuthContext) {
    return this.tree.tree(a);
  }
  @Post('customer-groups')
  @RequirePermissions('sites.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.tree.createGroup(a, groupBody.parse(b).name, r.ip);
  }
  @Patch('customer-groups/:id')
  @RequirePermissions('sites.write')
  rename(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.tree.renameGroup(a, id, groupBody.parse(b).name, r.ip);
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
}
