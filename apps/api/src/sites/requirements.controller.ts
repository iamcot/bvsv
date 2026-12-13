import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { workDateOf } from '@bvsv/shared';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { dateStr, found, fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { siteWhere } from '../scope/scope-where.js';

const weekdays = z
  .array(z.number().int().min(1).max(7))
  .min(1, 'Chọn ít nhất một thứ trong tuần')
  .transform((v) => [...new Set(v)].sort((x, y) => x - y));
const createSchema = z.object({
  shiftTemplateId: z.string().length(36),
  weekdays,
  headcount: z.number().int().min(0).max(500),
  fromDate: dateStr,
  toDate: dateStr.nullable().optional(),
});
const updateSchema = z.object({
  weekdays: weekdays.optional(),
  headcount: z.number().int().min(0).max(500).optional(),
  toDate: dateStr.nullable().optional(),
});

const view = (r: {
  id: string;
  postId: string;
  shiftTemplateId: string;
  weekdays: unknown;
  headcount: number;
  fromDate: Date;
  toDate: Date | null;
  contractLineId?: string | null;
}) => ({
  id: r.id,
  postId: r.postId,
  shiftTemplateId: r.shiftTemplateId,
  weekdays: r.weekdays as number[],
  headcount: r.headcount,
  fromDate: fromDate(r.fromDate),
  toDate: fromDate(r.toDate),
  contractLineId: r.contractLineId ?? null,
});

/**
 * Định biên: số người cần ở một vị trí gác, theo ca và thứ trong tuần, trong một khoảng ngày.
 * Hai dòng cùng vị trí + ca không được chồng cả khoảng ngày lẫn thứ (bảng ca cộng dồn sẽ đếm đôi).
 */
@Controller()
export class RequirementsController {
  constructor(private readonly audit: AuditService) {}
  private get db() {
    return getPrisma();
  }

  private async scopedPost(a: AuthContext, postId: string) {
    return found(await this.db.post.findFirst({ where: { id: postId, site: siteWhere(a.scope) } }));
  }

  private async assertNoOverlap(
    postId: string,
    shiftTemplateId: string,
    days: number[],
    from: string,
    to: string | null,
    ignoreId?: string,
  ) {
    const others = await this.db.postRequirement.findMany({
      where: { postId, shiftTemplateId, ...(ignoreId ? { id: { not: ignoreId } } : {}) },
    });
    for (const o of others) {
      const oFrom = fromDate(o.fromDate)!;
      const oTo = fromDate(o.toDate);
      const datesOverlap = oFrom <= (to ?? '9999-12-31') && from <= (oTo ?? '9999-12-31');
      const daysOverlap = (o.weekdays as number[]).some((d) => days.includes(d));
      if (datesOverlap && daysOverlap)
        throw new ConflictException(
          'Đã có định biên cho vị trí và ca này trùng thứ và khoảng ngày. Hãy sửa dòng cũ hoặc đặt ngày kết thúc cho nó.',
        );
    }
  }

  @Get('sites/:id/requirements')
  @RequirePermissions('sites.read')
  async list(@Auth() a: AuthContext, @Param('id') id: string) {
    found(
      await this.db.site.findFirst({ where: { AND: [{ id }, siteWhere(a.scope)] }, select: { id: true } }),
    );
    const rows = await this.db.postRequirement.findMany({
      where: { post: { siteId: id } },
      orderBy: [{ postId: 'asc' }, { fromDate: 'asc' }],
    });
    return rows.map(view);
  }

  @Post('posts/:id/requirements')
  @RequirePermissions('staffing.write')
  async create(
    @Auth() a: AuthContext,
    @Param('id') postId: string,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    const b = createSchema.parse(body);
    await this.scopedPost(a, postId);
    const shift = await this.db.shiftTemplate.findUnique({ where: { id: b.shiftTemplateId } });
    if (!shift) throw new BadRequestException('Mẫu ca không tồn tại');
    const to = b.toDate ?? null;
    if (to && to < b.fromDate) throw new BadRequestException('Ngày kết thúc phải sau ngày bắt đầu');
    await this.assertNoOverlap(postId, b.shiftTemplateId, b.weekdays, b.fromDate, to);
    const row = await this.db.postRequirement.create({
      data: {
        postId,
        shiftTemplateId: b.shiftTemplateId,
        weekdays: b.weekdays,
        headcount: b.headcount,
        fromDate: toDate(b.fromDate),
        toDate: to ? toDate(to) : null,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'post_requirement.create',
      entity: 'post_requirement',
      entityId: row.id,
      after: { postId, ...b },
      ip: r.ip,
    });
    return view(row);
  }

  @Patch('requirements/:id')
  @RequirePermissions('staffing.write')
  async update(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    const b = updateSchema.parse(body);
    const before = found(
      await this.db.postRequirement.findFirst({ where: { id, post: { site: siteWhere(a.scope) } } }),
    );
    const from = fromDate(before.fromDate)!;
    const to = b.toDate === undefined ? fromDate(before.toDate) : b.toDate;
    if (to && to < from) throw new BadRequestException('Ngày kết thúc phải sau ngày bắt đầu');
    const days = b.weekdays ?? (before.weekdays as number[]);
    await this.assertNoOverlap(before.postId, before.shiftTemplateId, days, from, to, id);
    const row = await this.db.postRequirement.update({
      where: { id },
      data: {
        weekdays: b.weekdays,
        headcount: b.headcount,
        toDate: b.toDate === undefined ? undefined : b.toDate ? toDate(b.toDate) : null,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'post_requirement.update',
      entity: 'post_requirement',
      entityId: id,
      before: view(before),
      after: b,
      ip: r.ip,
    });
    return view(row);
  }

  /** Dòng chưa có hiệu lực xóa được. Dòng đã áp dụng chỉ xóa được khi nhập tay và chưa có lịch ca/chấm công; còn lại đặt ngày kết thúc để giữ lịch sử. */
  @Delete('requirements/:id')
  @RequirePermissions('staffing.write')
  async remove(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    const before = found(
      await this.db.postRequirement.findFirst({ where: { id, post: { site: siteWhere(a.scope) } } }),
    );
    if (fromDate(before.fromDate)! <= workDateOf(a.scope.at)) {
      // Đã có hiệu lực: chỉ xóa được dòng nhập tay mà chưa có lịch ca hay chấm công nào gắn vào vị trí này.
      if (before.contractLineId)
        throw new ConflictException(
          'Định biên sinh từ hợp đồng và đã có hiệu lực: hãy sửa dòng hợp đồng hoặc đặt ngày kết thúc thay vì xóa.',
        );
      const [roster, events] = await Promise.all([
        this.db.rosterEntry.count({
          where: { postId: before.postId, shiftTemplateId: before.shiftTemplateId },
        }),
        this.db.attendanceEvent.count({ where: { postId: before.postId } }),
      ]);
      if (roster || events)
        throw new ConflictException(
          'Định biên đã có hiệu lực và vị trí này đã có lịch ca hoặc chấm công: hãy đặt ngày kết thúc thay vì xóa.',
        );
    }
    await this.db.postRequirement.delete({ where: { id } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'post_requirement.delete',
      entity: 'post_requirement',
      entityId: id,
      before: view(before),
      ip: r.ip,
    });
    return { ok: true };
  }
}
