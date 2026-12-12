import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { hasPermission } from '@bvsv/shared';
import { notifyEvent, officersOfSite, recipientsOf } from '@bvsv/core';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, paged, skipTake, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';

export interface CreateHandover {
  siteId: string;
  postId?: string;
  workDate: string;
  fromShiftTemplateId: string;
  toShiftTemplateId: string;
  headcountOut: number;
  headcountIn: number;
  equipmentNote?: string;
  incidentNote?: string;
  summary?: string;
}
export interface ListHandovers {
  page: number;
  pageSize: number;
  siteId?: string;
  from?: string;
  to?: string;
  status?: 'draft' | 'confirmed';
}

const include = {
  site: { select: { name: true, code: true } },
  post: { select: { name: true } },
  fromShift: { select: { name: true } },
  toShift: { select: { name: true } },
} as const;

/** Bàn giao ca (D3): ca giao lập phiếu (quân số, thiết bị, sự việc), người khác trong phạm vi xác nhận. */
@Injectable()
export class HandoversService {
  constructor(
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}
  private get db() {
    return getPrisma();
  }

  private async names(ids: string[]) {
    const rows = ids.length
      ? await this.db.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } })
      : [];
    return new Map(rows.map((u) => [u.id, u.fullName]));
  }

  private async view(
    rows: ((typeof include extends infer _ ? unknown : never) & {
      id: string;
      siteId: string;
      postId: string | null;
      workDate: Date;
      fromShiftTemplateId: string;
      toShiftTemplateId: string;
      headcountOut: number;
      headcountIn: number;
      equipmentNote: string | null;
      incidentNote: string | null;
      summary: string | null;
      status: string;
      createdBy: string;
      confirmedBy: string | null;
      confirmedAt: Date | null;
      createdAt: Date;
      site: { name: string; code: string };
      post: { name: string } | null;
      fromShift: { name: string };
      toShift: { name: string };
    })[],
  ) {
    const users = await this.names([
      ...new Set(rows.flatMap((r) => [r.createdBy, r.confirmedBy ?? '']).filter(Boolean)),
    ]);
    return rows.map((r) => ({
      id: r.id,
      siteId: r.siteId,
      siteName: r.site.name,
      siteCode: r.site.code,
      postId: r.postId,
      postName: r.post?.name ?? null,
      workDate: fromDate(r.workDate),
      fromShiftTemplateId: r.fromShiftTemplateId,
      fromShiftName: r.fromShift.name,
      toShiftTemplateId: r.toShiftTemplateId,
      toShiftName: r.toShift.name,
      headcountOut: r.headcountOut,
      headcountIn: r.headcountIn,
      equipmentNote: r.equipmentNote,
      incidentNote: r.incidentNote,
      summary: r.summary,
      status: r.status,
      createdBy: r.createdBy,
      createdByName: users.get(r.createdBy) ?? null,
      confirmedBy: r.confirmedBy,
      confirmedByName: r.confirmedBy ? (users.get(r.confirmedBy) ?? null) : null,
      confirmedAt: r.confirmedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  private inScope(a: AuthContext) {
    return { siteId: { in: [...a.scope.siteIds] } };
  }

  async create(a: AuthContext, input: CreateHandover, ip?: string) {
    if (!a.scope.siteIds.has(input.siteId)) found(null, 'Không tìm thấy mục tiêu');
    if (input.fromShiftTemplateId === input.toShiftTemplateId)
      throw new BadRequestException('Ca giao và ca nhận phải khác nhau');
    if (input.postId)
      found(
        await this.db.post.findFirst({ where: { id: input.postId, siteId: input.siteId } }),
        'Không tìm thấy vị trí gác',
      );
    const shifts = await this.db.shiftTemplate.count({
      where: { id: { in: [input.fromShiftTemplateId, input.toShiftTemplateId] } },
    });
    if (shifts !== 2) found(null, 'Không tìm thấy ca');
    const row = await this.db.shiftHandover.create({
      data: {
        siteId: input.siteId,
        postId: input.postId ?? null,
        workDate: toDate(input.workDate),
        fromShiftTemplateId: input.fromShiftTemplateId,
        toShiftTemplateId: input.toShiftTemplateId,
        headcountOut: input.headcountOut,
        headcountIn: input.headcountIn,
        equipmentNote: input.equipmentNote ?? null,
        incidentNote: input.incidentNote ?? null,
        summary: input.summary ?? null,
        createdBy: a.user.id,
        createdAt: this.clock.now(),
      },
      include,
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'handover.create',
      entity: 'shift_handover',
      entityId: row.id,
      after: {
        siteId: row.siteId,
        workDate: input.workDate,
        headcountOut: row.headcountOut,
        headcountIn: row.headcountIn,
        incident: !!row.incidentNote,
      },
      ip,
    });
    const now = this.clock.now();
    await notifyEvent(
      this.db,
      [officersOfSite(this.db, row.siteId, now), recipientsOf(this.db, row.siteId, 2, now)],
      a.user.id,
      {
        event: 'handover_created',
        refId: row.id,
        siteId: row.siteId,
        workDate: input.workDate,
        actorName: a.user.fullName,
        ...(row.incidentNote ? { message: 'Có ghi nhận sự việc.' } : {}),
      },
    );
    return (await this.view([row]))[0];
  }

  async list(a: AuthContext, q: ListHandovers) {
    if (q.siteId && !a.scope.siteIds.has(q.siteId)) found(null, 'Không tìm thấy mục tiêu');
    const where = {
      AND: [
        q.siteId ? { siteId: q.siteId } : this.inScope(a),
        q.status ? { status: q.status } : {},
        q.from || q.to
          ? {
              workDate: {
                ...(q.from ? { gte: toDate(q.from) } : {}),
                ...(q.to ? { lte: toDate(q.to) } : {}),
              },
            }
          : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.db.shiftHandover.findMany({
        where,
        include,
        orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }],
        ...skipTake(q),
      }),
      this.db.shiftHandover.count({ where }),
    ]);
    return paged(await this.view(rows), total, q);
  }

  async get(a: AuthContext, id: string) {
    const row = found(
      await this.db.shiftHandover.findFirst({ where: { AND: [{ id }, this.inScope(a)] }, include }),
      'Không tìm thấy phiếu bàn giao',
    );
    return (await this.view([row]))[0];
  }

  /** Xác nhận nhận ca: người có quyền chấm/xếp ca trong phạm vi, không phải người lập phiếu. */
  async confirm(a: AuthContext, id: string, ip?: string) {
    if (!hasPermission(a.permissions, 'attendance.write') && !hasPermission(a.permissions, 'roster.write'))
      throw new ForbiddenException('Không đủ quyền');
    const row = found(
      await this.db.shiftHandover.findFirst({ where: { AND: [{ id }, this.inScope(a)] } }),
      'Không tìm thấy phiếu bàn giao',
    );
    if (row.createdBy === a.user.id)
      throw new ForbiddenException(
        'Người lập phiếu không tự xác nhận; cần người nhận ca hoặc quản lý xác nhận',
      );
    const upd = await this.db.shiftHandover.updateMany({
      where: { id, status: 'draft' },
      data: { status: 'confirmed', confirmedBy: a.user.id, confirmedAt: this.clock.now() },
    });
    if (upd.count !== 1) throw new ConflictException('Phiếu bàn giao đã được xác nhận');
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'handover.confirm',
      entity: 'shift_handover',
      entityId: id,
      ip,
    });
    await notifyEvent(this.db, [[row.createdBy]], a.user.id, {
      event: 'handover_confirmed',
      refId: id,
      siteId: row.siteId,
      workDate: fromDate(row.workDate) as string,
      actorName: a.user.fullName,
    });
    return this.get(a, id);
  }
}
