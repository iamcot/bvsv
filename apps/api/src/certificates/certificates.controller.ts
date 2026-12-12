import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr, pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { CertificatesService } from './certificates.service.js';
import { SafetyTrainingService } from './safety-training.service.js';

const id = z.string().length(36);
const text = (n: number) => z.string().trim().max(n);
const category = z.enum(['security', 'fire', 'first_aid', 'other']);

const typeCreate = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[a-z0-9_]+$/, 'Mã chỉ gồm chữ thường, số, gạch dưới'),
  name: text(150).min(1),
  category: category.default('other'),
  validityMonths: z.number().int().min(1).max(600).nullable().optional(),
});
const typeUpdate = z.object({
  name: text(150).min(1).optional(),
  category: category.optional(),
  validityMonths: z.number().int().min(1).max(600).nullable().optional(),
  isActive: z.boolean().optional(),
});

const certFields = {
  number: text(64).nullable().optional(),
  issuedOn: dateStr.nullable().optional(),
  expiresOn: dateStr.nullable().optional(),
  issuer: text(150).nullable().optional(),
  note: text(500).nullable().optional(),
};
const certCreate = z.object({ employeeId: id, typeId: id, ...certFields });
const certUpdate = z.object({ typeId: id.optional(), ...certFields });
const certList = pageSchema.extend({
  q: z.string().trim().max(100).optional(),
  typeId: id.optional(),
  employeeId: id.optional(),
  status: z.enum(['no_expiry', 'valid', 'expiring', 'expired']).optional(),
  /** Hết hạn trong N ngày tới (đã quá hạn cũng tính khi `withExpired`). */
  withinDays: z.coerce.number().int().min(0).max(365).optional(),
});

const courseFields = {
  title: text(200).min(1),
  typeId: id.nullable().optional(),
  orgUnitId: id.nullable().optional(),
  startsOn: dateStr,
  endsOn: dateStr.nullable().optional(),
  location: text(200).nullable().optional(),
  trainer: text(150).nullable().optional(),
  note: text(500).nullable().optional(),
};
const courseCreate = z.object(courseFields);
const courseUpdate = z
  .object({ ...courseFields, status: z.enum(['planned', 'done', 'cancelled']) })
  .partial();
const courseList = pageSchema.extend({
  status: z.enum(['planned', 'done', 'cancelled']).optional(),
  /** Chỉ khóa cấp chứng chỉ thuộc nhóm này (D10 dùng `fire` cho PCCC/CNCH). */
  category: category.optional(),
  from: dateStr.optional(),
  to: dateStr.optional(),
});
const attendeesAdd = z.object({ employeeIds: z.array(id).min(1).max(200) });
const attendeeUpdate = z.object({
  result: z.enum(['registered', 'passed', 'failed', 'absent']).optional(),
  score: z.number().min(0).max(100).nullable().optional(),
  note: text(300).nullable().optional(),
  /** Khi đạt: số chứng chỉ, ngày cấp, hạn (mặc định ngày kết thúc khóa và hạn theo loại). */
  number: text(64).nullable().optional(),
  issuedOn: dateStr.optional(),
  expiresOn: dateStr.nullable().optional(),
});

const safetyQuery = z.object({
  customerId: id.optional(),
  unitId: id.optional(),
  onlyShort: z.enum(['0', '1']).optional(),
});

@Controller()
export class CertificatesController {
  constructor(
    private readonly svc: CertificatesService,
    private readonly safety: SafetyTrainingService,
  ) {}

  // ---- Huấn luyện PCCC/CNCH (D10) ----
  @Get('safety-training/coverage')
  @RequirePermissions('people.read')
  safetyCoverage(@Auth() a: AuthContext, @Query() q: unknown) {
    const p = safetyQuery.parse(q);
    return this.safety.coverage(a, {
      customerId: p.customerId,
      unitId: p.unitId,
      onlyShort: p.onlyShort === '1',
    });
  }
  @Get('safety-training/due')
  @RequirePermissions('people.read')
  safetyDue(@Auth() a: AuthContext, @Query() q: unknown) {
    const { withinDays } = z
      .object({ withinDays: z.coerce.number().int().min(0).max(365).default(90) })
      .parse(q);
    return this.safety.due(a, withinDays);
  }
  @Put('safety-training/sites/:id/minimum')
  @RequirePermissions('sites.write')
  safetyMinimum(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.safety.setMinimum(
      a,
      i,
      z.object({ minimum: z.number().int().min(0).max(999) }).parse(b).minimum,
      r.ip,
    );
  }

  @Get('certificate-types')
  @RequirePermissions('people.read')
  types() {
    return this.svc.listTypes();
  }
  @Post('certificate-types')
  @RequirePermissions('people.write')
  createType(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.createType(a, typeCreate.parse(b), r.ip);
  }
  @Patch('certificate-types/:id')
  @RequirePermissions('people.write')
  updateType(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.updateType(a, i, typeUpdate.parse(b), r.ip);
  }

  @Get('certificates')
  @RequirePermissions('people.read')
  list(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.list(a, certList.parse(q));
  }
  /** Báo cáo: số chứng chỉ theo loại và tình trạng hạn. Khai báo trước `certificates/:id`. */
  @Get('certificates/summary')
  @RequirePermissions('people.read')
  summary(@Auth() a: AuthContext) {
    return this.svc.summary(a);
  }
  @Post('certificates')
  @RequirePermissions('people.write')
  create(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.create(a, certCreate.parse(b), r.ip);
  }
  @Patch('certificates/:id')
  @RequirePermissions('people.write')
  update(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.update(a, i, certUpdate.parse(b), r.ip);
  }
  @Delete('certificates/:id')
  @HttpCode(200)
  @RequirePermissions('people.write')
  remove(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.svc.remove(a, i, r.ip);
  }

  @Get('training-courses')
  @RequirePermissions('people.read')
  courses(@Query() q: unknown) {
    return this.svc.listCourses(courseList.parse(q));
  }
  @Post('training-courses')
  @RequirePermissions('people.write')
  createCourse(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.createCourse(a, courseCreate.parse(b), r.ip);
  }
  @Get('training-courses/:id')
  @RequirePermissions('people.read')
  course(@Auth() a: AuthContext, @Param('id') i: string) {
    return this.svc.getCourse(a, i);
  }
  @Patch('training-courses/:id')
  @RequirePermissions('people.write')
  updateCourse(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.updateCourse(a, i, courseUpdate.parse(b), r.ip);
  }
  @Post('training-courses/:id/attendees')
  @RequirePermissions('people.write')
  addAttendees(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.addAttendees(a, i, attendeesAdd.parse(b).employeeIds, r.ip);
  }
  @Patch('training-courses/:id/attendees/:employeeId')
  @RequirePermissions('people.write')
  updateAttendee(
    @Auth() a: AuthContext,
    @Param('id') i: string,
    @Param('employeeId') e: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.svc.updateAttendee(a, i, e, attendeeUpdate.parse(b), r.ip);
  }
  @Delete('training-courses/:id/attendees/:employeeId')
  @HttpCode(200)
  @RequirePermissions('people.write')
  removeAttendee(
    @Auth() a: AuthContext,
    @Param('id') i: string,
    @Param('employeeId') e: string,
    @Req() r: AuthedRequest,
  ) {
    return this.svc.removeAttendee(a, i, e, r.ip);
  }
}
