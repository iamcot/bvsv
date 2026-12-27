import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { readImageBody, type RawRes } from '../storage/image.js';
import { StaffAttendanceService } from './staff-attendance.service.js';

const punchSchema = z.object({
  idempotencyKey: z.string().min(8).max(64),
  kind: z.enum(['in', 'out']),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  gpsAccuracyM: z.number().min(0).max(100000).optional(),
  photoKey: z.string().max(255).optional(),
});

const image = (body: unknown) => readImageBody(body, 2 * 1024 * 1024);
const sendImage = (res: RawRes, f: { contentType: string; data: Buffer }) => {
  res.setHeader('Content-Type', f.contentType);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.end(f.data);
};

@Controller('staff-attendance')
export class StaffAttendanceController {
  constructor(private readonly staff: StaffAttendanceService) {}

  // Các route "của tôi" chỉ cần đăng nhập: ai có hồ sơ nhân viên đều tự chấm được.

  @Get('me')
  me(@Auth() a: AuthContext) {
    return this.staff.me(a);
  }

  @Post('me/photo')
  @HttpCode(201)
  upload(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.staff.upload(a, image(body));
  }

  @Post('me/punch')
  @HttpCode(201)
  punch(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.staff.punch(a, punchSchema.parse(body));
  }

  /** Một khung của màn quét tự nhận: đã nhận ra chính người đăng nhập chưa. */
  @Get('me/face')
  myFace(@Auth() a: AuthContext) {
    return this.staff.myFace(a);
  }

  @Get('me/face/:id/photo')
  async myFacePhoto(@Auth() a: AuthContext, @Param('id') id: string, @Res() res: RawRes) {
    sendImage(res, await this.staff.myFacePhoto(a, id));
  }

  @Delete('me/face/pending')
  cancelFace(@Auth() a: AuthContext) {
    return this.staff.cancelFace(a);
  }

  @Post('me/face/scan')
  @HttpCode(200)
  scan(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.staff.scan(a, image(body));
  }

  @Post('me/face')
  @HttpCode(201)
  face(@Auth() a: AuthContext, @Body() body: unknown, @Query('angle') angle: string | undefined) {
    const ang = z.enum(['front', 'left', 'right', 'up', 'down']).catch('front').parse(angle);
    return this.staff.requestFace(a, image(body), ang);
  }

  @Get('recipients')
  @RequirePermissions('rules.write')
  recipients() {
    return this.staff.recipientCandidates();
  }

  @Get('config')
  @RequirePermissions('rules.write')
  config() {
    return this.staff.config();
  }

  @Put('config')
  @RequirePermissions('rules.write')
  setConfig(@Auth() a: AuthContext, @Body() body: unknown, @Req() r: AuthedRequest) {
    return this.staff.setConfig(a, body, r.ip);
  }

  @Get('workplaces')
  @RequirePermissions('rules.write')
  workplaces(@Auth() a: AuthContext) {
    return this.staff.workplaces(a);
  }

  @Put('workplaces/:orgUnitId')
  @RequirePermissions('rules.write')
  setWorkplace(
    @Auth() a: AuthContext,
    @Param('orgUnitId') unit: string,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.staff.setWorkplace(a, unit, body, r.ip);
  }

  @Delete('workplaces/:orgUnitId')
  @RequirePermissions('rules.write')
  removeWorkplace(@Auth() a: AuthContext, @Param('orgUnitId') unit: string, @Req() r: AuthedRequest) {
    return this.staff.removeWorkplace(a, unit, r.ip);
  }

  @Get('log')
  @RequirePermissions('reports.read')
  log(@Auth() a: AuthContext, @Query() q: unknown) {
    const p = z.object({ from: dateStr, to: dateStr }).parse(q);
    return this.staff.log(a, p.from, p.to);
  }

  @Get('punches/:id/photo')
  @RequirePermissions('reports.read')
  async punchPhoto(@Auth() a: AuthContext, @Param('id') id: string, @Res() res: RawRes) {
    sendImage(res, await this.staff.punchPhoto(a, id));
  }

  @Get('punches/:id/location')
  @RequirePermissions('reports.read')
  punchLocation(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.staff.punchLocation(a, id);
  }

  @Get('face-requests')
  @RequirePermissions('people.write')
  faceRequests(@Auth() a: AuthContext) {
    return this.staff.faceRequests(a);
  }

  @Post('face-recheck')
  @HttpCode(200)
  @RequirePermissions('people.write')
  faceRecheck(@Auth() a: AuthContext, @Req() r: AuthedRequest) {
    return this.staff.recheckAll(a, r.ip);
  }

  @Get('face-requests/:id/photo')
  @RequirePermissions('people.write')
  async faceRequestPhoto(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Query('profile') profile: string | undefined,
    @Res() res: RawRes,
  ) {
    sendImage(res, await this.staff.faceRequestPhoto(a, id, profile === '1'));
  }

  @Post('face-requests/:id')
  @HttpCode(200)
  @RequirePermissions('people.write')
  decideFace(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    const b = z.object({ approve: z.boolean() }).parse(body);
    return this.staff.decideFace(a, id, b.approve, r.ip);
  }
}
