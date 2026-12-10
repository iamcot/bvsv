import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions } from '../auth/auth.decorators.js';
import { Clock } from '../common/clock.js';
import { dateStr } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { workDateOf } from '@bvsv/shared';
import { AttendanceService } from './attendance.service.js';
import { BoardService } from './board.service.js';

const id = z.string().length(36);
const punchSchema = z.object({
  idempotencyKey: z.string().min(8).max(64),
  method: z.enum(['qr', 'manual', 'remote']),
  kind: z.enum(['in', 'out']),
  siteId: id,
  employeeId: id.optional(),
  qrToken: z.string().min(8).max(64).optional(),
  rosterEntryId: id.optional(),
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
});

@Controller('attendance')
export class AttendanceController {
  constructor(
    private readonly attendance: AttendanceService,
    private readonly board: BoardService,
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

  @Get('history')
  @RequirePermissions('attendance.write')
  history(@Auth() a: AuthContext, @Query() q: unknown, @Req() _r: unknown) {
    const d = z.object({ workDate: dateStr.optional() }).parse(q).workDate ?? workDateOf(this.clock.now());
    return this.attendance.history(a, d);
  }
}
