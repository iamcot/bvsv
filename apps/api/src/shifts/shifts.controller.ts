import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { found, hhmm, uniq } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';

export const SHIFT_KINDS = [
  'h24',
  'day12',
  'night12',
  'shift8',
  'office',
  'reinforce',
  'escort',
  'special',
] as const;
const fields = {
  kind: z.enum(SHIFT_KINDS).optional(),
  name: z.string().min(1).max(100),
  startTime: hhmm,
  endTime: hhmm,
  paidHours: z.number().min(0).max(24),
  workUnits: z.number().min(0).max(10),
  checkinFrom: hhmm,
  checkinTo: hhmm,
  checkoutFrom: hhmm,
  checkoutTo: hhmm,
  lockAfterMin: z
    .number()
    .int()
    .min(0)
    .max(24 * 60)
    .optional(),
};
const createSchema = z
  .object({ code: z.string().min(1).max(32), ...fields })
  .refine((v) => v.startTime !== v.endTime, 'Giờ vào và giờ ra không được trùng');
const updateSchema = z.object(fields).partial().extend({ isActive: z.boolean().optional() });

/** Ca qua đêm khi giờ ra không sau giờ vào (vd. 18:00 -> 06:00). */
const crosses = (start: string, end: string): boolean => end <= start;

/** Mẫu ca dùng chung toàn công ty (không theo phạm vi): ai có `shifts.read` đều đọc, `shifts.write` mới sửa. */
@Controller('shift-templates')
export class ShiftsController {
  constructor(private readonly audit: AuditService) {}
  private get db() {
    return getPrisma();
  }

  @Get()
  @RequirePermissions('shifts.read')
  list() {
    return this.db.shiftTemplate.findMany({ orderBy: { startTime: 'asc' } });
  }

  @Post()
  @RequirePermissions('shifts.write')
  async create(@Auth() a: AuthContext, @Body() body: unknown, @Req() r: AuthedRequest) {
    const b = createSchema.parse(body);
    const row = await uniq(
      this.db.shiftTemplate.create({ data: { ...b, crossesMidnight: crosses(b.startTime, b.endTime) } }),
      'Mã ca đã tồn tại',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'shift_template.create',
      entity: 'shift_template',
      entityId: row.id,
      after: b,
      ip: r.ip,
    });
    return row;
  }

  @Patch(':id')
  @RequirePermissions('shifts.write')
  async update(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    const b = updateSchema.parse(body);
    const before = found(await this.db.shiftTemplate.findUnique({ where: { id } }));
    const start = b.startTime ?? before.startTime;
    const end = b.endTime ?? before.endTime;
    if (start === end) throw new BadRequestException('Giờ vào và giờ ra không được trùng');
    const row = await this.db.shiftTemplate.update({
      where: { id },
      data: { ...b, crossesMidnight: crosses(start, end) },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'shift_template.update',
      entity: 'shift_template',
      entityId: id,
      before: Object.fromEntries(
        Object.keys(b).map((k) => [k, String((before as Record<string, unknown>)[k])]),
      ),
      after: b,
      ip: r.ip,
    });
    return row;
  }
}
