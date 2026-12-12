import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { Clock } from '../common/clock.js';
import { dateStr } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { workDateOf } from '@bvsv/shared';
import { AttendanceService } from './attendance.service.js';
import { BoardService } from './board.service.js';
import { readImageBody } from '../storage/image.js';
import { FaceReviewService } from './face-review.service.js';
import { FaceService } from './face.service.js';
import { ShiftOpsService } from './shift-ops.service.js';

const id = z.string().length(36);
const punchSchema = z.object({
  idempotencyKey: z.string().min(8).max(64),
  method: z.enum(['qr', 'manual', 'remote', 'face']),
  kind: z.enum(['in', 'out']),
  siteId: id,
  employeeId: id.optional(),
  qrToken: z.string().min(8).max(64).optional(),
  /** Mã QR dán tại mục tiêu; có thì phải khớp mục tiêu (chưa bắt buộc). */
  siteQrToken: z.string().min(8).max(128).optional(),
  rosterEntryId: id.optional(),
  postId: id.optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  gpsAccuracyM: z.number().min(0).max(100000).optional(),
  mockLocation: z.boolean().optional(),
  photoKey: z.string().max(255).optional(),
  note: z.string().max(500).optional(),
  offline: z.boolean().optional(),
  deviceAt: z.string().datetime().optional(),
  deviceMonotonicMs: z.number().int().min(0).optional(),
  deviceId: id.optional(),
  callAt: z.string().datetime().optional(),
  earlyOut: z.boolean().optional(),
});

@Controller('attendance')
export class AttendanceController {
  constructor(
    private readonly attendance: AttendanceService,
    private readonly board: BoardService,
    private readonly ops: ShiftOpsService,
    private readonly faces: FaceService,
    private readonly faceReviews: FaceReviewService,
    private readonly clock: Clock,
  ) {}

  /** 201 khi ghi mới, 200 khi gửi lại cùng idempotencyKey. */
  @Post('events')
  @RequirePermissions('attendance.write')
  async punch(
    @Auth() a: AuthContext,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: { status(n: number): void },
  ) {
    const r = await this.attendance.punch(a, punchSchema.parse(body));
    res.status(r.duplicate ? 200 : 201);
    return r;
  }

  @Post('events/:id/void')
  @HttpCode(201)
  @RequirePermissions('attendance.write')
  voidEvent(@Auth() a: AuthContext, @Param('id') eventId: string, @Body() body: unknown) {
    return this.attendance.voidEvent(
      a,
      eventId,
      z.object({ reason: z.string().min(1).max(500) }).parse(body).reason,
    );
  }

  @Get('sites/:siteId/board')
  @RequirePermissions('attendance.write')
  siteBoard(@Auth() a: AuthContext, @Param('siteId') siteId: string, @Query() q: unknown) {
    return this.board.board(
      a,
      siteId,
      z.object({ workDate: dateStr.optional(), shiftTemplateId: id.optional() }).parse(q),
    );
  }

  /** Báo nghỉ trên trang trực ca: leave = có phép, absent = không phép. */
  @Post('roster/:id/absence')
  @HttpCode(201)
  @RequirePermissions('attendance.write')
  absence(@Auth() a: AuthContext, @Param('id') rid: string, @Body() body: unknown, @Req() r: AuthedRequest) {
    const b = z
      .object({
        kind: z.enum(['leave', 'absent', 'sick', 'unpaid', 'training']),
        note: z.string().max(200).optional(),
      })
      .parse(body);
    return this.ops.markAbsence(a, rid, b, r.ip);
  }

  @Delete('roster/:id/absence')
  @RequirePermissions('attendance.write')
  clearAbsence(@Auth() a: AuthContext, @Param('id') rid: string, @Req() r: AuthedRequest) {
    return this.ops.clearAbsence(a, rid, r.ip);
  }

  /** Đổi ca: người khác trực thay ca này. */
  @Post('roster/:id/swap')
  @HttpCode(201)
  @RequirePermissions('attendance.write')
  swap(@Auth() a: AuthContext, @Param('id') rid: string, @Body() body: unknown, @Req() r: AuthedRequest) {
    const b = z.object({ employeeId: id, note: z.string().max(200).optional() }).parse(body);
    return this.ops.swap(a, rid, b, r.ip);
  }

  /** Trả người điều động dư về (chưa chấm vào). */
  @Post('roster/:id/release')
  @HttpCode(201)
  @RequirePermissions('attendance.write')
  release(@Auth() a: AuthContext, @Param('id') rid: string, @Body() body: unknown, @Req() r: AuthedRequest) {
    const b = z.object({ note: z.string().max(200).optional() }).parse(body ?? {});
    return this.ops.release(a, rid, b.note, r.ip);
  }

  /** Ảnh hồ sơ của nhân viên có lịch tại mục tiêu (404 khi chưa có ảnh). */
  @Get('sites/:siteId/photos/:employeeId')
  @RequirePermissions('attendance.write')
  async photo(
    @Auth() a: AuthContext,
    @Param('siteId') siteId: string,
    @Param('employeeId') employeeId: string,
    @Res() res: { setHeader(k: string, v: string): void; end(b: Buffer): void },
  ) {
    const f = await this.ops.photo(a, siteId, employeeId);
    if (!f) throw new NotFoundException();
    res.setHeader('Content-Type', f.contentType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.end(f.data);
  }

  /** Cập nhật ảnh hồ sơ (thân thô image/jpeg|png, tối đa 3 MB) cho nhân viên có lịch/biên chế tại mục tiêu. */
  @Post('sites/:siteId/photos/:employeeId')
  @RequirePermissions('attendance.write')
  uploadPhoto(
    @Auth() a: AuthContext,
    @Param('siteId') siteId: string,
    @Param('employeeId') employeeId: string,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.ops.setPhoto(a, siteId, employeeId, readImageBody(body, 3 * 1024 * 1024), r.ip);
  }

  /** Quét khuôn mặt trong một khung hình, so khớp 1:N với nhân viên của mục tiêu (không ghi lượt chấm). */
  @Post('sites/:siteId/faces/match')
  @HttpCode(200)
  @RequirePermissions('attendance.write')
  matchFaces(@Auth() a: AuthContext, @Param('siteId') siteId: string, @Body() body: unknown) {
    return this.faces.match(a, siteId, readImageBody(body, 3 * 1024 * 1024).buf);
  }

  /** Khuôn mặt của nhân viên: trạng thái, số ảnh mẫu, ngưỡng. */
  @Get('sites/:siteId/faces/:employeeId')
  @RequirePermissions('attendance.write')
  faceStatus(
    @Auth() a: AuthContext,
    @Param('siteId') siteId: string,
    @Param('employeeId') employeeId: string,
  ) {
    return this.faces.status(a, siteId, employeeId);
  }

  /** Đăng ký thêm một ảnh mẫu (thân thô image/jpeg|png đã crop 3x4). `?profile=1` đặt luôn làm ảnh hồ sơ. */
  @Post('sites/:siteId/faces/:employeeId')
  @RequirePermissions('attendance.write')
  enrollFace(
    @Auth() a: AuthContext,
    @Param('siteId') siteId: string,
    @Param('employeeId') employeeId: string,
    @Query('profile') profile: string | undefined,
    @Query('angle') angle: string | undefined,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    const ang = z.enum(['front', 'left', 'right', 'up', 'down']).catch('front').parse(angle);
    return this.faces.enroll(
      a,
      siteId,
      employeeId,
      readImageBody(body, 3 * 1024 * 1024),
      profile === '1',
      r.ip,
      ang,
    );
  }

  /** Bật / tắt nhận diện khuôn mặt của một nhân viên (giữ ảnh mẫu). */
  @Post('sites/:siteId/faces/:employeeId/enabled')
  @HttpCode(200)
  @RequirePermissions('attendance.write')
  faceEnabled(
    @Auth() a: AuthContext,
    @Param('siteId') siteId: string,
    @Param('employeeId') employeeId: string,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    const b = z.object({ enabled: z.boolean() }).parse(body);
    return this.faces.setEnabled(a, siteId, employeeId, b.enabled, r.ip);
  }

  /** Thử nhận diện bằng một ảnh vừa chụp (không ghi lượt chấm). */
  @Post('sites/:siteId/faces/:employeeId/test')
  @HttpCode(200)
  @RequirePermissions('attendance.write')
  testFace(
    @Auth() a: AuthContext,
    @Param('siteId') siteId: string,
    @Param('employeeId') employeeId: string,
    @Body() body: unknown,
  ) {
    return this.faces.test(a, siteId, employeeId, readImageBody(body, 3 * 1024 * 1024).buf);
  }

  @Delete('sites/:siteId/faces/:employeeId')
  @RequirePermissions('attendance.write')
  removeFaces(
    @Auth() a: AuthContext,
    @Param('siteId') siteId: string,
    @Param('employeeId') employeeId: string,
    @Req() r: AuthedRequest,
  ) {
    return this.faces.remove(a, siteId, employeeId, undefined, r.ip);
  }

  @Delete('sites/:siteId/faces/:employeeId/:templateId')
  @RequirePermissions('attendance.write')
  removeFace(
    @Auth() a: AuthContext,
    @Param('siteId') siteId: string,
    @Param('employeeId') employeeId: string,
    @Param('templateId') templateId: string,
    @Req() r: AuthedRequest,
  ) {
    return this.faces.remove(a, siteId, employeeId, templateId, r.ip);
  }

  /** Nhận diện 1:N: ảnh đã tải (`photoKey`) so với mọi nhân viên có lịch/biên chế tại mục tiêu. Không ghi lượt chấm. */
  @Post('sites/:siteId/faces-identify')
  @HttpCode(200)
  @RequirePermissions('attendance.write')
  async identifyFace(@Auth() a: AuthContext, @Param('siteId') siteId: string, @Body() body: unknown) {
    const b = z
      .object({
        photoKey: z.string().max(255),
        /** Có thì tự chấm luôn khi nhận ra chắc chắn (điểm >= `autoScore`, đúng pool mục tiêu); hoàn tác bằng `events/:id/void`. */
        auto: punchSchema
          .omit({
            method: true,
            siteId: true,
            employeeId: true,
            photoKey: true,
            qrToken: true,
            siteQrToken: true,
          })
          .optional(),
      })
      .parse(body);
    const res = await this.faces.identify(a, siteId, b.photoKey);
    const best = res.candidates[0];
    if (!b.auto || res.result !== 'match' || !best || !best.inSite) return res;
    if (best.score < (await this.faces.policy()).autoScore) return { ...res, autoPunched: null };
    try {
      const punched = await this.attendance.punch(a, {
        ...b.auto,
        method: 'face',
        siteId,
        employeeId: best.employeeId,
        photoKey: b.photoKey,
      });
      return { ...res, autoPunched: punched };
    } catch (e) {
      // Không tự chấm được (ngoài khung giờ, không có ca...): trả kết quả nhận diện để cán bộ xác nhận/chọn tay.
      const r = (e as { getResponse?: () => unknown }).getResponse?.() as
        { code?: string; message?: string } | undefined;
      return {
        ...res,
        autoPunched: null,
        autoError: { code: r?.code ?? 'punch_failed', message: r?.message ?? 'Không chấm được' },
      };
    }
  }

  /** Chính sách chấm mặt không đạt: `flag` (ghi nhận + gắn cờ) hoặc `block` (từ chối). */
  @Get('face-policy')
  @RequirePermissions('rules.write')
  facePolicy() {
    return this.faces.policy();
  }

  @Put('face-policy')
  @RequirePermissions('rules.write')
  setFacePolicy(@Auth() a: AuthContext, @Body() body: unknown, @Req() r: AuthedRequest) {
    return this.faces.setPolicy(a, body, r.ip);
  }

  /** Hậu kiểm chấm mặt: các lượt gắn cờ `face_*` kèm điểm khớp, lọc theo trạng thái/cờ/mục tiêu/ngày. */
  @Get('face-reviews')
  @RequirePermissions('alerts.read')
  faceReviewList(@Auth() a: AuthContext, @Query() q: unknown) {
    const p = z
      .object({
        status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending'),
        flag: z.enum(['face_mismatch', 'face_gray', 'face_unverified']).optional(),
        siteId: id.optional(),
        from: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        to: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        limit: z.coerce.number().int().min(1).max(500).default(200),
      })
      .parse(q);
    return this.faceReviews.list(a, p);
  }

  /** Quản lý duyệt (giữ lượt chấm) hoặc loại (hủy lượt chấm, bắt buộc lý do) một lượt chấm mặt đã gắn cờ. */
  @Post('events/:id/face-review')
  @HttpCode(200)
  @RequirePermissions('alerts.resolve')
  faceReview(
    @Auth() a: AuthContext,
    @Param('id') eventId: string,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    const b = z
      .object({ decision: z.enum(['approved', 'rejected']), note: z.string().max(500).optional() })
      .parse(body);
    return this.faceReviews.review(a, eventId, b.decision, b.note, r.ip);
  }

  @Get('history')
  @RequirePermissions('attendance.write')
  history(@Auth() a: AuthContext, @Query() q: unknown, @Req() _r: unknown) {
    const d = z.object({ workDate: dateStr.optional() }).parse(q).workDate ?? workDateOf(this.clock.now());
    return this.attendance.history(a, d);
  }
}
