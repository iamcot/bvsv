import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { hasPermission, shiftOccurrence, workDateOf } from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { toTimes } from '../attendance/day.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, paged, skipTake, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere } from '../scope/scope-where.js';

export interface CreateDispatch {
  employeeId?: string;
  qrToken?: string;
  toSiteId: string;
  workDate: string;
  shiftTemplateId: string;
  postId?: string;
  reason: string;
  replacesEmployeeId?: string;
}

/**
 * Điều động đột xuất (F-33/F-34). Người nhận lệnh phải thuộc phạm vi của người tạo ⇒ có hiệu lực ngay (`active`);
 * ngược lại (cán bộ/chi nhánh khác, người ngoài danh sách) ⇒ `draft` chờ bên quản lý người đó xác nhận.
 * Cả hai trường hợp đều chuyển lịch ca của người đó sang mục tiêu nhận ngay, để chấm được tại chỗ.
 */
@Injectable()
export class DispatchService {
  constructor(
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}
  private get db() {
    return getPrisma();
  }

  private view(
    d: {
      id: string;
      employeeId: string;
      fromSiteId: string | null;
      toSiteId: string;
      fromAt: Date;
      toAt: Date;
      reason: string | null;
      status: string;
      requestedBy: string;
      confirmedBy: string | null;
      rosterEntryId: string | null;
      replacesEmployeeId?: string | null;
      createdAt: Date;
    },
    extra: Record<string, unknown> = {},
  ) {
    return {
      id: d.id,
      employeeId: d.employeeId,
      fromSiteId: d.fromSiteId,
      toSiteId: d.toSiteId,
      fromAt: d.fromAt.toISOString(),
      toAt: d.toAt.toISOString(),
      reason: d.reason,
      status: d.status,
      pendingConfirmation: d.status === 'draft',
      requestedBy: d.requestedBy,
      confirmedBy: d.confirmedBy,
      rosterEntryId: d.rosterEntryId,
      replacesEmployeeId: d.replacesEmployeeId ?? null,
      createdAt: d.createdAt.toISOString(),
      ...extra,
    };
  }

  async create(a: AuthContext, input: CreateDispatch, ip?: string) {
    const now = this.clock.now();
    if (!a.scope.siteIds.has(input.toSiteId))
      throw new ForbiddenException('Mục tiêu nhận ngoài phạm vi của bạn');
    if (input.reason.trim().length < 5)
      throw new BadRequestException('Bắt buộc ghi lý do (tối thiểu 5 ký tự)');
    if (input.workDate < workDateOf(new Date(now.getTime() - 86400_000)))
      throw new BadRequestException('Không điều động cho ngày đã qua');
    const emp = found(
      await this.db.employee.findFirst({
        where: input.qrToken ? { qrToken: input.qrToken } : { id: input.employeeId },
        include: { person: { select: { fullName: true } } },
      }),
      'Không tìm thấy nhân viên',
    );
    if (emp.status !== 'active') throw new BadRequestException('Nhân viên không ở trạng thái đang làm việc');
    const tpl = found(
      await this.db.shiftTemplate.findFirst({ where: { id: input.shiftTemplateId, isActive: true } }),
      'Mẫu ca không tồn tại',
    );
    if (
      input.postId &&
      !(await this.db.post.findFirst({
        where: { id: input.postId, siteId: input.toSiteId },
        select: { id: true },
      }))
    ) {
      throw new BadRequestException('Vị trí không thuộc mục tiêu nhận');
    }
    if (input.replacesEmployeeId) await this.checkReplaces(input.replacesEmployeeId, emp.id);
    const occ = shiftOccurrence(input.workDate, toTimes(tpl));
    const scope = { ...a.scope, at: now };
    const mine = Boolean(
      await this.db.employee.findFirst({
        where: { AND: [{ id: emp.id }, employeeWhere(scope)] },
        select: { id: true },
      }),
    );
    const status = mine ? ('active' as const) : ('draft' as const);

    const row = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM employees WHERE id = ${emp.id} FOR UPDATE`;
      const open = await tx.dispatch.findFirst({
        where: {
          employeeId: emp.id,
          status: { in: ['draft', 'active'] },
          fromAt: { lt: occ.lockAt },
          toAt: { gt: occ.checkinFrom },
        },
      });
      if (open) throw new ConflictException('Nhân viên đã có lệnh điều động trùng thời gian');
      const key = {
        employeeId: emp.id,
        workDate: toDate(input.workDate),
        shiftTemplateId: input.shiftTemplateId,
      };
      const existing = await tx.rosterEntry.findUnique({
        where: { employeeId_workDate_shiftTemplateId: key },
      });
      let fromSiteId: string | null = null;
      let entryId: string;
      if (existing && existing.status === 'planned') {
        if (existing.siteId === input.toSiteId)
          throw new ConflictException('Nhân viên đã có ca ở mục tiêu này');
        if (await tx.attendanceEvent.count({ where: { rosterEntryId: existing.id } }))
          throw new ConflictException('Ca hiện tại đã có lượt chấm, không điều động được');
        fromSiteId = existing.siteId;
        await tx.rosterEntry.update({
          where: { id: existing.id },
          data: { siteId: input.toSiteId, postId: input.postId ?? null, source: 'dispatch' },
        });
        entryId = existing.id;
      } else if (existing) {
        await tx.rosterEntry.update({
          where: { id: existing.id },
          data: {
            status: 'planned',
            siteId: input.toSiteId,
            postId: input.postId ?? null,
            source: 'dispatch',
          },
        });
        entryId = existing.id;
      } else {
        entryId = (
          await tx.rosterEntry.create({
            data: { ...key, siteId: input.toSiteId, postId: input.postId ?? null, source: 'dispatch' },
          })
        ).id;
      }
      const data = {
        employeeId: emp.id,
        fromSiteId,
        toSiteId: input.toSiteId,
        fromAt: occ.checkinFrom,
        toAt: occ.lockAt,
        reason: input.reason.trim(),
        status,
        requestedBy: a.user.id,
        confirmedBy: status === 'active' ? a.user.id : null,
        rosterEntryId: entryId,
        replacesEmployeeId: input.replacesEmployeeId ?? null,
        createdAt: now,
      };
      // Một ca chỉ gắn một lệnh (rosterEntryId duy nhất): lệnh đã hủy trước đó được dùng lại.
      const prior = await tx.dispatch.findUnique({ where: { rosterEntryId: entryId } });
      if (prior && prior.status !== 'cancelled') throw new ConflictException('Ca này đã có lệnh điều động');
      return prior ? tx.dispatch.update({ where: { id: prior.id }, data }) : tx.dispatch.create({ data });
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'dispatch.create',
      entity: 'dispatch',
      entityId: row.id,
      after: {
        employeeId: emp.id,
        toSiteId: input.toSiteId,
        workDate: input.workDate,
        shiftTemplateId: input.shiftTemplateId,
        status,
        fromSiteId: row.fromSiteId,
      },
      ip,
    });
    // Người ngoài phạm vi chỉ lộ họ tên để đối chiếu, không lộ hồ sơ.
    return this.view(row, {
      employee: { id: emp.id, fullName: emp.person.fullName },
      workDate: input.workDate,
    });
  }

  /** Người được thay phải là nhân viên có thật và khác người được điều động (chỉ để in lệnh). */
  private async checkReplaces(replacesId: string, employeeId: string) {
    if (replacesId === employeeId)
      throw new BadRequestException('Người được thay trùng người được điều động');
    if (!(await this.db.employee.findUnique({ where: { id: replacesId }, select: { id: true } })))
      throw new BadRequestException('Không tìm thấy nhân sự được thay');
  }

  /** Điều kiện "thấy được lệnh": mục tiêu nhận/nguồn trong phạm vi, mình tạo, hoặc người của đơn vị mình. */
  visibleWhere(a: AuthContext) {
    const sites = [...a.scope.siteIds];
    return {
      OR: [
        { toSiteId: { in: sites } },
        { fromSiteId: { in: sites } },
        { requestedBy: a.user.id },
        { employee: { orgUnitId: { in: [...a.scope.unitIds] } } },
      ],
    };
  }

  /** Sửa người được thay (in trong lệnh) khi lệnh chưa hủy. */
  async setReplaces(a: AuthContext, id: string, replacesEmployeeId: string | null, ip?: string) {
    const d = found(await this.db.dispatch.findFirst({ where: { AND: [{ id }, this.visibleWhere(a)] } }));
    if (d.status === 'cancelled') throw new ConflictException('Lệnh đã hủy');
    if (replacesEmployeeId) await this.checkReplaces(replacesEmployeeId, d.employeeId);
    const row = await this.db.dispatch.update({ where: { id }, data: { replacesEmployeeId } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'dispatch.update',
      entity: 'dispatch',
      entityId: id,
      before: { replacesEmployeeId: d.replacesEmployeeId },
      after: { replacesEmployeeId },
      ip,
    });
    return this.view(row);
  }

  /** Bên quản lý người được điều động: có người đó trong phạm vi (theo đơn vị hoặc mục tiêu nguồn). */
  private async isOwnerSide(
    a: AuthContext,
    d: { employeeId: string; fromSiteId: string | null },
  ): Promise<boolean> {
    if (d.fromSiteId && a.scope.siteIds.has(d.fromSiteId)) return true;
    const e = await this.db.employee.findFirst({ where: { id: d.employeeId }, select: { orgUnitId: true } });
    return Boolean(e && a.scope.unitIds.has(e.orgUnitId));
  }

  async confirm(a: AuthContext, id: string, ip?: string) {
    const d = found(await this.db.dispatch.findUnique({ where: { id } }));
    if (d.status !== 'draft') throw new ConflictException('Lệnh không ở trạng thái chờ xác nhận');
    if (d.requestedBy === a.user.id)
      throw new ForbiddenException('Người tạo lệnh không tự xác nhận được lệnh cần bên kia duyệt');
    if (!(await this.isOwnerSide(a, d)))
      throw new ForbiddenException('Chỉ bên quản lý nhân viên mới xác nhận được');
    const row = await this.db.dispatch.update({
      where: { id },
      data: { status: 'active', confirmedBy: a.user.id },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'dispatch.confirm',
      entity: 'dispatch',
      entityId: id,
      before: { status: 'draft' },
      after: { status: 'active' },
      ip,
    });
    return this.view(row);
  }

  /** Hủy/từ chối: chỉ khi ca chưa có lượt chấm (đã chấm thì sửa bằng đơn giải trình). Trả lịch ca về mục tiêu cũ. */
  async cancel(a: AuthContext, id: string, ip?: string) {
    const d = found(await this.db.dispatch.findUnique({ where: { id } }));
    if (d.status === 'cancelled') return this.view(d);
    const allowed =
      d.requestedBy === a.user.id || a.scope.siteIds.has(d.toSiteId) || (await this.isOwnerSide(a, d));
    if (!allowed) found(null);
    if (!d.rosterEntryId) throw new ConflictException('Lệnh không gắn ca');
    const rid = d.rosterEntryId;
    const row = await this.db.$transaction(async (tx) => {
      if (await tx.attendanceEvent.count({ where: { rosterEntryId: rid } })) {
        throw new ConflictException({
          code: 'has_punches',
          message: 'Ca đã có lượt chấm, hủy bằng đơn giải trình',
        });
      }
      await tx.rosterEntry.update({
        where: { id: rid },
        data: d.fromSiteId ? { siteId: d.fromSiteId, postId: null, source: 'plan' } : { status: 'cancelled' },
      });
      return tx.dispatch.update({ where: { id }, data: { status: 'cancelled' } });
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'dispatch.cancel',
      entity: 'dispatch',
      entityId: id,
      before: { status: d.status },
      after: { status: 'cancelled' },
      ip,
    });
    return this.view(row);
  }

  async list(
    a: AuthContext,
    q: {
      page: number;
      pageSize: number;
      status?: 'draft' | 'active' | 'cancelled';
      view?: 'incoming' | 'outgoing' | 'to_confirm';
    },
  ) {
    const sites = [...a.scope.siteIds];
    const units = [...a.scope.unitIds];
    const mineVisible = this.visibleWhere(a);
    const view =
      q.view === 'incoming'
        ? { toSiteId: { in: sites } }
        : q.view === 'outgoing'
          ? { OR: [{ fromSiteId: { in: sites } }, { employee: { orgUnitId: { in: units } } }] }
          : q.view === 'to_confirm'
            ? {
                status: 'draft' as const,
                NOT: { requestedBy: a.user.id },
                OR: [{ fromSiteId: { in: sites } }, { employee: { orgUnitId: { in: units } } }],
              }
            : {};
    const where = { AND: [mineVisible, view, q.status ? { status: q.status } : {}] };
    const [rows, total] = await Promise.all([
      this.db.dispatch.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          employee: { select: { id: true, person: { select: { fullName: true } } } },
          replaces: { select: { id: true, person: { select: { fullName: true } } } },
          toSite: { select: { id: true, code: true, name: true } },
          fromSite: { select: { id: true, code: true, name: true } },
          rosterEntry: { select: { workDate: true, shiftTemplateId: true } },
        },
        ...skipTake(q),
      }),
      this.db.dispatch.count({ where }),
    ]);
    return paged(
      rows.map((r) =>
        this.view(r, {
          employee: { id: r.employee.id, fullName: r.employee.person.fullName },
          replaces: r.replaces ? { id: r.replaces.id, fullName: r.replaces.person.fullName } : null,
          toSite: r.toSite,
          fromSite: r.fromSite,
          workDate: r.rosterEntry ? fromDate(r.rosterEntry.workDate) : null,
          canConfirm:
            r.status === 'draft' &&
            r.requestedBy !== a.user.id &&
            hasPermission(a.permissions, 'dispatch.write'),
        }),
      ),
      total,
      q,
    );
  }
}
