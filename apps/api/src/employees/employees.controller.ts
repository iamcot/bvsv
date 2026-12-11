import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr, pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { EmployeesService } from './employees.service.js';

const kind = z.enum(['official', 'probation', 'seasonal']);
const status = z.enum(['active', 'suspended', 'resigned', 'abandoned']);
const listQuery = pageSchema.extend({
  q: z.string().max(100).optional(),
  status: status.optional(),
  kind: kind.optional(),
  orgUnitId: z.string().length(36).optional(),
  siteId: z.string().length(36).optional(),
});
const createSchema = z.object({
  fullName: z.string().min(1).max(191),
  cccd: z.string().regex(/^\d{9}$|^\d{12}$/, 'CCCD gồm 9 hoặc 12 chữ số'),
  dob: dateStr.optional(),
  gender: z.string().max(10).optional(),
  phone: z.string().max(20).optional(),
  hometown: z.string().max(255).optional(),
  orgUnitId: z.string().length(36),
  title: z.string().max(100).optional(),
  kind: kind.optional(),
  startDate: dateStr,
});
const updateSchema = z.object({
  title: z.string().max(100).nullable().optional(),
  kind: kind.optional(),
  status: status.optional(),
  orgUnitId: z.string().length(36).optional(),
});
const assignSchema = z.object({
  siteId: z.string().length(36),
  postId: z.string().length(36).optional(),
  fromDate: dateStr,
  toDate: dateStr.optional(),
});

@Controller()
export class EmployeesController {
  constructor(private readonly people: EmployeesService) {}

  @Get('employees')
  @RequirePermissions('people.read')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.people.list(a, listQuery.parse(q));
  }
  /** In thẻ QR hàng loạt: `?ids=a,b,c` (tối đa 100). Khai báo trước `employees/:id`. */
  @Get('employees/qr-cards')
  @RequirePermissions('people.write')
  qrCards(@Auth() a: AuthContext, @Query('ids') ids?: string) {
    const list = z
      .array(z.string().length(36))
      .min(1)
      .max(100)
      .parse((ids ?? '').split(',').filter(Boolean));
    return this.people.qrCards(a, list);
  }
  @Post('employees/:id/qr/rotate')
  @RequirePermissions('people.write')
  rotateQr(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.people.rotateQr(a, id, r.ip);
  }
  @Get('employees/:id')
  @RequirePermissions('people.read')
  get(@Auth() a: AuthContext, @Param('id') id: string, @Query('reveal') reveal?: string) {
    return this.people.get(a, id, reveal === 'cccd');
  }
  @Post('employees')
  @RequirePermissions('people.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.people.create(a, createSchema.parse(b), r.ip);
  }
  @Patch('employees/:id')
  @RequirePermissions('people.write')
  update(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.people.update(a, id, updateSchema.parse(b), r.ip);
  }
  @Post('employees/:id/assignments')
  @RequirePermissions('people.write')
  assign(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.people.assign(a, id, assignSchema.parse(b), r.ip);
  }
  @Patch('assignments/:id')
  @RequirePermissions('people.write')
  endAssignment(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.people.endAssignment(a, id, z.object({ toDate: dateStr }).parse(b).toDate, r.ip);
  }
}
