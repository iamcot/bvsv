import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import {
  customerFieldTypeSchema,
  customerProfileSchema,
  reminderConfigSchema,
  reminderInputSchema,
} from '@bvsv/shared';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { RemindersService } from './reminders.service.js';

const listQuery = z.object({
  subjectType: z.enum(['customer']).optional(),
  subjectId: z.string().length(36).optional(),
  kind: z.enum(['field', 'custom']).optional(),
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

/** Nhắc việc chung + hồ sơ khách hàng. Xem: `sites.read`; sửa: `sites.write`; người nhận chung: chỉ admin (`reminders.config`). */
@Controller()
export class RemindersController {
  constructor(private readonly svc: RemindersService) {}

  @Get('reminders')
  @RequirePermissions('sites.read')
  list(@Query() q: unknown) {
    return this.svc.list(listQuery.parse(q));
  }
  @Post('reminders')
  @RequirePermissions('sites.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.create(a, reminderInputSchema.parse(b), r.ip);
  }
  @Put('reminders/:id')
  @RequirePermissions('sites.write')
  update(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.update(a, id, reminderInputSchema.parse(b), r.ip);
  }
  @Delete('reminders/:id')
  @HttpCode(204)
  @RequirePermissions('sites.write')
  async remove(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    await this.svc.remove(a, id, r.ip);
  }

  @Get('reminder-config')
  @RequirePermissions('reminders.config')
  config() {
    return this.svc.config();
  }
  @Put('reminder-config')
  @RequirePermissions('reminders.config')
  setConfig(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.setConfig(a, reminderConfigSchema.parse(b), r.ip);
  }
  /** Danh sách tài khoản để chọn người nhận riêng cho một việc. */
  @Get('reminder-recipients')
  @RequirePermissions('sites.write')
  recipients() {
    return this.svc.recipientCandidates();
  }

  @Get('customer-field-types')
  @RequirePermissions('sites.read')
  fieldTypes() {
    return this.svc.fieldTypes();
  }
  @Post('customer-field-types')
  @RequirePermissions('customers.fields')
  createFieldType(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.createFieldType(a, customerFieldTypeSchema.parse(b), r.ip);
  }
  @Put('customer-field-types/:id')
  @RequirePermissions('customers.fields')
  updateFieldType(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.svc.updateFieldType(a, id, customerFieldTypeSchema.parse(b), r.ip);
  }
  @Delete('customer-field-types/:id')
  @HttpCode(204)
  @RequirePermissions('customers.fields')
  async deleteFieldType(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    await this.svc.deleteFieldType(a, id, r.ip);
  }

  @Get('customers/:id/profile')
  @RequirePermissions('sites.read')
  profile(@Param('id') id: string) {
    return this.svc.customerProfile(id);
  }
  @Put('customers/:id/profile')
  @RequirePermissions('sites.write')
  saveProfile(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.saveCustomerProfile(a, id, customerProfileSchema.parse(b), r.ip);
  }
}
