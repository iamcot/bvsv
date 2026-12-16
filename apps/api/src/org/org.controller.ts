import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { OrgService } from './org.service.js';

/** Mã ngắn trong mã mục tiêu: chữ hoa + số, tối đa 8 ký tự. */
const shortCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{1,8}$/, 'Mã ngắn gồm chữ không dấu và số, tối đa 8 ký tự');
const createSchema = z.object({
  parentId: z.string().length(36),
  kind: z.enum(['region', 'branch']),
  code: z.string().min(1).max(32),
  shortCode: shortCodeSchema.nullable().optional(),
  name: z.string().min(1).max(191),
});
const updateSchema = z.object({
  shortCode: shortCodeSchema.nullable().optional(),
  name: z.string().min(1).max(191).optional(),
  isActive: z.boolean().optional(),
  parentId: z.string().length(36).optional(),
});

@Controller('org-units')
export class OrgController {
  constructor(private readonly org: OrgService) {}

  @Get()
  @RequirePermissions('org.read')
  tree(@Auth() a: AuthContext) {
    return this.org.tree(a);
  }

  @Post()
  @RequirePermissions('org.write')
  create(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.org.create(a, createSchema.parse(body), req.ip);
  }

  @Patch(':id')
  @RequirePermissions('org.write')
  update(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.org.update(a, id, updateSchema.parse(body), req.ip);
  }
}
