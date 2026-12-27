import { randomBytes } from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { dossierSchema } from '@bvsv/shared';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr, pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { readImageBody, type RawRes } from '../storage/image.js';
import { STORAGE, type Storage } from '../storage/storage.js';
import { EmployeesService } from './employees.service.js';
import { HrService } from './hr.service.js';

const kind = z.enum(['official', 'probation', 'seasonal']);
const division = z.enum(['guard', 'office']);
const status = z.enum(['active', 'suspended', 'resigned', 'abandoned', 'standby', 'pending', 'rejected']);
const updateStatus = z.enum(['active', 'suspended', 'resigned', 'abandoned', 'standby']);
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
  division: division.optional(),
  startDate: dateStr,
  onboarding: z.boolean().optional(),
});
const opt = (max: number) => z.string().trim().max(max).nullable().optional();
const updateSchema = z.object({
  fullName: z.string().trim().min(1).max(191).optional(),
  gender: opt(10),
  hometown: opt(255),
  previousAddress: opt(255),
  relativePhone: opt(100),
  company: opt(100),
  staffNo: opt(32),
  officerId: z.string().length(36).nullable().optional(),
  socialInsuranceNo: opt(32),
  socialInsuranceFrom: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .nullable()
    .optional(),
  insuranceNote: opt(500),
  dossier: dossierSchema.nullable().optional(),
  shiftRule: z.enum(['any', 'prefer', 'only']).optional(),
  preferredShiftId: z.string().length(36).nullable().optional(),
  title: z.string().max(100).nullable().optional(),
  phone: opt(20),
  dob: dateStr.nullable().optional(),
  education: opt(50),
  cccdIssuedAt: dateStr.nullable().optional(),
  cccdIssuedPlace: opt(255),
  permanentAddress: opt(255),
  kind: kind.optional(),
  division: division.optional(),
  status: updateStatus.optional(),
  orgUnitId: z.string().length(36).optional(),
  heightCm: z.number().int().min(100).max(250).nullable().optional(),
  weightKg: z.number().min(30).max(250).nullable().optional(),
  healthNote: z.string().trim().max(2000).nullable().optional(),
  healthCheckedAt: dateStr.nullable().optional(),
});
const transferSchema = z
  .object({
    ids: z.array(z.string().length(36)).min(1).max(200),
    orgUnitId: z.string().length(36).optional(),
    officerId: z.string().length(36).nullable().optional(),
    division: division.optional(),
  })
  .refine(
    (v) => v.orgUnitId !== undefined || v.officerId !== undefined || v.division !== undefined,
    'Chọn đơn vị, cán bộ phụ trách hoặc khối',
  );
const assignSchema = z.object({
  siteId: z.string().length(36),
  postId: z.string().length(36).optional(),
  fromDate: dateStr,
  toDate: dateStr.optional(),
});

const contractType = z.enum(['probation', 'fixed_term', 'indefinite', 'seasonal']);
const contractBase = {
  contractNo: z.string().trim().min(1).max(50),
  type: contractType,
  startDate: dateStr,
  endDate: dateStr.nullable().optional(),
  salaryNote: z.string().trim().max(255).nullable().optional(),
  fileKey: z.string().trim().max(255).nullable().optional(),
};
const contractCreate = z.object(contractBase);
const contractUpdate = z
  .object({
    ...contractBase,
    status: z.enum(['active', 'expired', 'terminated']),
  })
  .partial();
const endReason = z.enum(['resigned', 'abandoned', 'terminated', 'contract_end']);

@Controller()
export class EmployeesController {
  constructor(
    private readonly people: EmployeesService,
    private readonly hr: HrService,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}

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
  /** Chuyển đơn vị quản lý / cán bộ phụ trách cho nhiều người một lần. */
  @Post('employees/transfer')
  @RequirePermissions('people.write')
  transfer(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.people.transfer(a, transferSchema.parse(b), r.ip);
  }
  @Post('employees/:id/qr/rotate')
  @RequirePermissions('people.write')
  rotateQr(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.people.rotateQr(a, id, r.ip);
  }
  /** Danh sách đã nghỉ việc. Khai báo trước `employees/:id`. */
  @Get('employees/resigned')
  @RequirePermissions('people.read')
  resigned(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.hr.resigned(
      a,
      pageSchema
        .extend({
          from: dateStr.optional(),
          to: dateStr.optional(),
          reason: endReason.optional(),
          q: z.string().max(100).optional(),
        })
        .parse(q),
    );
  }
  @Get('labor-contracts/expiring')
  @RequirePermissions('people.read')
  expiringContracts(@Auth() a: AuthContext, @Query() q: unknown) {
    const p = pageSchema.extend({ days: z.coerce.number().int().min(1).max(365).default(30) }).parse(q);
    return this.hr.expiring(a, p.days, p);
  }
  @Get('employees/:id/labor-contracts')
  @RequirePermissions('people.read')
  laborContracts(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.hr.listContracts(a, id);
  }
  @Post('employees/:id/labor-contracts')
  @RequirePermissions('people.write')
  addLaborContract(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.hr.createContract(a, id, contractCreate.parse(b), r.ip);
  }
  @Patch('labor-contracts/:id')
  @RequirePermissions('people.write')
  updateLaborContract(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.hr.updateContract(a, id, contractUpdate.parse(b), r.ip);
  }
  @Post('employees/:id/approve')
  @RequirePermissions('people.write')
  approve(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.hr.approve(
      a,
      id,
      z
        .object({ note: z.string().trim().max(500).optional(), standby: z.boolean().optional() })
        .parse(b ?? {}),
      r.ip,
    );
  }
  @Post('employees/:id/reject')
  @RequirePermissions('people.write')
  reject(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.hr.reject(a, id, z.object({ note: z.string().trim().min(3).max(500) }).parse(b).note, r.ip);
  }
  @Post('employees/:id/terminate')
  @RequirePermissions('people.write')
  terminate(@Auth() a: AuthContext, @Param('id') id: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.hr.terminate(
      a,
      id,
      z.object({ endDate: dateStr, endReason, note: z.string().trim().max(255).optional() }).parse(b),
      r.ip,
    );
  }
  @Get('employees/:id')
  @RequirePermissions('people.read')
  get(@Auth() a: AuthContext, @Param('id') id: string, @Query('reveal') reveal?: string) {
    return this.people.get(a, id, reveal === 'cccd');
  }
  /** Ảnh chân dung (in trong lệnh điều động): thân thô image/jpeg|png, tối đa 3 MB. */
  @Post('employees/:id/photo')
  @RequirePermissions('people.write')
  async uploadPhoto(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    const img = readImageBody(body, 3 * 1024 * 1024);
    await this.people.photoKey(a, id); // kiểm tra phạm vi trước khi ghi file
    const key = `people/${id}/${randomBytes(9).toString('base64url')}.${img.ext}`;
    await this.storage.put(key, img.buf, img.contentType);
    return this.people.setPhoto(a, id, key, r.ip);
  }
  @Get('employees/:id/photo')
  @RequirePermissions('people.read')
  async photo(@Auth() a: AuthContext, @Param('id') id: string, @Res() res: RawRes) {
    const key = await this.people.photoKey(a, id);
    const f = key ? await this.storage.get(key) : null;
    if (!f) throw new NotFoundException('Chưa có ảnh');
    res.setHeader('Content-Type', f.contentType);
    // Không giữ cache: đổi ảnh xong mọi màn (lưới trực ca, lệnh điều động, hồ sơ) phải thấy ảnh mới ngay.
    res.setHeader('Cache-Control', 'private, no-cache');
    res.end(f.data);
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
