import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { dateStr, found, fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';

const multiplier = z.number().min(1).max(10);
const listQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() });
const createSchema = z.object({
  date: dateStr,
  name: z.string().min(1).max(100),
  multiplier: multiplier.optional(),
});
const updateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  multiplier: multiplier.optional(),
});

const view = (h: { date: Date; name: string; multiplier: unknown }) => ({
  date: fromDate(h.date)!,
  name: h.name,
  multiplier: Number(h.multiplier),
});

/** Ngày lễ dùng chung toàn công ty: `shifts.read` xem, `shifts.write` sửa. */
@Controller('holidays')
export class HolidaysController {
  constructor(private readonly audit: AuditService) {}
  private get db() {
    return getPrisma();
  }

  @Get()
  @RequirePermissions('shifts.read')
  async list(@Query() q: unknown) {
    const { year } = listQuery.parse(q);
    const rows = await this.db.holiday.findMany({
      where: year ? { date: { gte: toDate(`${year}-01-01`), lte: toDate(`${year}-12-31`) } } : {},
      orderBy: { date: 'asc' },
    });
    return rows.map(view);
  }

  @Post()
  @RequirePermissions('shifts.write')
  async create(@Auth() a: AuthContext, @Body() body: unknown, @Req() r: AuthedRequest) {
    const b = createSchema.parse(body);
    if (await this.db.holiday.findUnique({ where: { date: toDate(b.date) } }))
      throw new ConflictException('Ngày này đã có trong lịch ngày lễ');
    const row = await this.db.holiday.create({
      data: { date: toDate(b.date), name: b.name, multiplier: b.multiplier ?? 3 },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'holiday.create',
      entity: 'holiday',
      entityId: b.date,
      after: b,
      ip: r.ip,
    });
    return view(row);
  }

  @Patch(':date')
  @RequirePermissions('shifts.write')
  async update(
    @Auth() a: AuthContext,
    @Param('date') date: string,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    const d = dateStr.parse(date);
    const b = updateSchema.parse(body);
    const before = found(await this.db.holiday.findUnique({ where: { date: toDate(d) } }));
    const row = await this.db.holiday.update({ where: { date: toDate(d) }, data: b });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'holiday.update',
      entity: 'holiday',
      entityId: d,
      before: view(before),
      after: b,
      ip: r.ip,
    });
    return view(row);
  }

  @Delete(':date')
  @RequirePermissions('shifts.write')
  async remove(@Auth() a: AuthContext, @Param('date') date: string, @Req() r: AuthedRequest) {
    const d = dateStr.parse(date);
    const before = found(await this.db.holiday.findUnique({ where: { date: toDate(d) } }));
    await this.db.holiday.delete({ where: { date: toDate(d) } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'holiday.delete',
      entity: 'holiday',
      entityId: d,
      before: view(before),
      ip: r.ip,
    });
    return { ok: true };
  }
}
