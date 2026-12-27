import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr, pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { UsersService } from './users.service.js';

const id = z.string().length(36);
const role = z.object({ roleCode: z.string().min(1).max(32), orgUnitId: id });
const site = z.object({ siteId: id, fromDate: dateStr, toDate: dateStr.nullish() });
const password = z.string().min(8).max(128);
const createSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,64}$/, 'Tên đăng nhập 3-64 ký tự a-z, 0-9, . _ -'),
  fullName: z.string().trim().min(1).max(191),
  phone: z.string().trim().max(20).optional(),
  employeeId: id.optional(),
  password: password.optional(),
  roles: z.array(role).max(20),
  sites: z.array(site).max(200).optional(),
});
const updateSchema = z.object({
  fullName: z.string().trim().min(1).max(191).optional(),
  phone: z.string().trim().max(20).nullable().optional(),
  employeeId: id.nullable().optional(),
  roles: z.array(role).max(20).optional(),
  sites: z.array(site).max(200).optional(),
});
const listQuery = pageSchema.extend({
  q: z.string().max(100).optional(),
  status: z.enum(['active', 'locked']).optional(),
  roleCode: z.string().max(32).optional(),
  noRole: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
const resetSchema = z.object({ password: password.optional() });

@Controller()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('roles')
  @RequirePermissions('users.read')
  roles(@Auth() a: AuthContext) {
    return this.users.listRoles(a);
  }
  @Get('users')
  @RequirePermissions('users.read')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.users.list(a, listQuery.parse(q));
  }
  @Get('users/:id')
  @RequirePermissions('users.read')
  get(@Auth() a: AuthContext, @Param('id') i: string) {
    return this.users.get(a, i);
  }
  @Post('users')
  @RequirePermissions('users.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.users.create(a, createSchema.parse(b), r.ip);
  }
  @Patch('users/:id')
  @RequirePermissions('users.write')
  update(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.users.update(a, i, updateSchema.parse(b), r.ip);
  }
  @Delete('users/:id')
  @RequirePermissions('users.write')
  remove(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.users.remove(a, i, r.ip);
  }
  @Post('users/:id/lock')
  @HttpCode(200)
  @RequirePermissions('users.write')
  lock(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.users.lock(a, i, r.ip);
  }
  @Post('users/:id/unlock')
  @HttpCode(200)
  @RequirePermissions('users.write')
  unlock(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.users.unlock(a, i, r.ip);
  }
  @Post('users/:id/reset-password')
  @HttpCode(200)
  @RequirePermissions('users.write')
  reset(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.users.resetPassword(a, i, resetSchema.parse(b ?? {}).password, r.ip);
  }
}
