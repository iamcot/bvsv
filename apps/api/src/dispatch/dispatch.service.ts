import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { loadRules } from '@bvsv/core';
import {
  distanceMeters,
  hasPermission,
  rankCandidates,
  shiftOccurrence,
  vnInstant,
  workDateOf,
  type CandidateState,
} from '@bvsv/shared';
import { BookLockService } from '../book-lock/book-lock.service.js';
import { AuditService } from '../audit/audit.service.js';
import { toTimes } from '../attendance/day.service.js';
import { Clock } from '../common/clock.js';
import { StandardsService } from './standards.service.js';
import { found, fromDate, paged, skipTake, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere } from '../scope/scope-where.js';
import {
  attachToStaffRequest,
  detachFromStaffRequest,
  managersOfUnit,
  notifyEvent,
  officersOfSite,
  recipientsOf,
  StaffRequestFull,
} from '@bvsv/core';

const nextDay = (s: string): string =>
  new Date(Date.parse(`${s}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10);

export interface CreateDispatch {
  employeeId?: string;
  qrToken?: string;
  toSiteId: string;
  workDate: string;
  shiftTemplateId: string;
  postId?: string;
  reason: string;
  replacesEmployeeId?: string;
  /** Cho qua khi chưa đạt tiêu chuẩn mục tiêu (cần quyền `dispatch.exception` và lý do). */
  exceptionApproved?: boolean;
  exceptionReason?: string;
}

/**
 * Điều động đột xuất (F-33/F-34). Người nhận lệnh phải thuộc phạm vi của người tạo ⇒ có hiệu lực ngay (`active`);
 * ngược lại (cán bộ/chi nhánh khác, người ngoài danh sách) ⇒ `draft` chờ bên quản lý người đó xác nhận.
 * Cả hai trường hợp đều chuyển lịch ca của người đó sang mục tiêu nhận ngay, để chấm được tại chỗ.
 * Hiệu lực của lệnh = đúng một ca của một ngày công: từ lúc mở chấm vào của ca đến lúc khóa công (`fromAt`–`toAt`).
 * Hết khung đó lệnh tự hết hiệu lực (lịch sử giữ nguyên); điều động nhiều ngày thì tạo lệnh cho từng ngày.
 */
@Injectable()
export class DispatchService {
  constructor(
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly standards: StandardsService,
    private readonly book: BookLockService,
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
      standardUnmet?: unknown;
      exceptionReason?: string | null;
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
      standardUnmet: Array.isArray(d.standardUnmet) ? d.standardUnmet : [],
      exceptionReason: d.exceptionReason ?? null,
      createdAt: d.createdAt.toISOString(),
      ...extra,
    };
  }

  /** Thông báo qua lại giữa bên chấm công (cán bộ mục tiêu) và bên quản lý (hành chính) cho lệnh điều động. */
  private async notifyDispatch(
    event: 'dispatch_pending' | 'dispatch_created' | 'dispatch_confirmed' | 'dispatch_cancelled',
    a: AuthContext,
    d: { id: string; employeeId: string; fromSiteId: string | null; toSiteId: string; requestedBy: string },
    at: { workDate?: string; shiftTemplateId?: string },
  ): Promise<void> {
    try {
      const now = this.clock.now();
      const [emp, sites, rosterEntry] = await Promise.all([
        this.db.employee.findUnique({
          where: { id: d.employeeId },
          select: { orgUnitId: true, person: { select: { fullName: true } } },
        }),
        this.db.site.findMany({
          where: { id: { in: [d.toSiteId, ...(d.fromSiteId ? [d.fromSiteId] : [])] } },
          select: { id: true, name: true },
        }),
        at.workDate
          ? null
          : this.db.dispatch.findUnique({
              where: { id: d.id },
              select: { rosterEntry: { select: { workDate: true, shiftTemplateId: true } } },
            }),
      ]);
      const name = (id: string | null) => sites.find((x) => x.id === id)?.name;
      const ownerSide = emp ? managersOfUnit(this.db, emp.orgUnitId, ['hr_branch', 'hr_head']) : [];
      const toSide = [officersOfSite(this.db, d.toSiteId, now), recipientsOf(this.db, d.toSiteId, 2, now)];
      const fromSide = d.fromSiteId ? [officersOfSite(this.db, d.fromSiteId, now)] : [];
      const requester = [d.requestedBy];
      const recipients =
        event === 'dispatch_pending'
          ? [ownerSide, ...fromSide]
          : event === 'dispatch_created'
            ? [...toSide, ...fromSide]
            : event === 'dispatch_confirmed'
              ? [requester, ...toSide]
              : [requester, ...toSide, ...fromSide, ownerSide];
      const re = rosterEntry?.rosterEntry;
      await notifyEvent(this.db, recipients, a.user.id, {
        event,
        refId: d.id,
        employeeId: d.employeeId,
        employeeName: emp?.person.fullName,
        siteId: d.toSiteId,
        toSiteName: name(d.toSiteId),
        ...(d.fromSiteId ? { fromSiteName: name(d.fromSiteId) } : {}),
        workDate: at.workDate ?? (re ? (fromDate(re.workDate) ?? undefined) : undefined),
        ...(at.shiftTemplateId || re ? { shiftTemplateId: at.shiftTemplateId ?? re?.shiftTemplateId } : {}),
        actorName: a.user.fullName,
      } as never);
    } catch {
      /* best effort */
    }
  }

  async create(a: AuthContext, input: CreateDispatch, ip?: string) {
    const now = this.clock.now();
    if (!a.scope.siteIds.has(input.toSiteId))
      throw new ForbiddenException('Mục tiêu nhận ngoài phạm vi của bạn');
    if (input.reason.trim().length < 5)
      throw new BadRequestException('Bắt buộc ghi lý do (tối thiểu 5 ký tự)');
    if (input.workDate < workDateOf(new Date(now.getTime() - 86400_000)))
      throw new BadRequestException('Không điều động cho ngày đã qua');
    await this.book.assertEditable('attendance', input.workDate, null, a.user.id);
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
    // Tiêu chuẩn khách hàng của mục tiêu nhận: warn thì cho qua và lưu lại; block thì cần duyệt ngoại lệ.
    const std = await this.standards.check(emp.id, input.toSiteId, input.workDate);
    let exceptionReason: string | null = null;
    if (!std.ok && std.enforcement === 'block') {
      if (!input.exceptionApproved)
        throw new UnprocessableEntityException({
          code: 'standard_unmet',
          message: 'Nhân viên chưa đạt tiêu chuẩn của mục tiêu nhận',
          unmet: std.unmet,
        });
      if (!hasPermission(a.permissions, 'dispatch.exception'))
        throw new ForbiddenException('Không có quyền duyệt ngoại lệ tiêu chuẩn');
      if (!input.exceptionReason?.trim())
        throw new BadRequestException('Ghi lý do duyệt ngoại lệ (tối thiểu 5 ký tự)');
      exceptionReason = input.exceptionReason.trim();
    }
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
        standardUnmet: std.unmet as never,
        exceptionReason,
        exceptionBy: exceptionReason ? a.user.id : null,
        createdAt: now,
      };
      // Một ca chỉ gắn một lệnh (rosterEntryId duy nhất): lệnh đã hủy trước đó được dùng lại.
      const prior = await tx.dispatch.findUnique({ where: { rosterEntryId: entryId } });
      if (prior && prior.status !== 'cancelled') throw new ConflictException('Ca này đã có lệnh điều động');
      const saved = prior
        ? await tx.dispatch.update({ where: { id: prior.id }, data })
        : await tx.dispatch.create({ data });
      // Có yêu cầu xin người bù cho ca này: gắn lệnh vào, đủ thì đóng; đã đủ thì không cho điều dư.
      try {
        await attachToStaffRequest(
          tx,
          {
            dispatchId: saved.id,
            siteId: input.toSiteId,
            workDate: toDate(input.workDate),
            shiftTemplateId: input.shiftTemplateId,
          },
          a.user.id,
          now,
        );
      } catch (e) {
        if (e instanceof StaffRequestFull)
          throw new ConflictException({ code: 'over_requested', message: e.message });
        throw e;
      }
      return saved;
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
        ...(std.unmet.length ? { standardUnmet: std.unmet.map((u) => u.code), exceptionReason } : {}),
      },
      ip,
    });
    await this.notifyDispatch(status === 'draft' ? 'dispatch_pending' : 'dispatch_created', a, row, {
      workDate: input.workDate,
      shiftTemplateId: input.shiftTemplateId,
    });
    // Người ngoài phạm vi chỉ lộ họ tên để đối chiếu, không lộ hồ sơ.
    return this.view(row, {
      employee: { id: emp.id, fullName: emp.person.fullName },
      workDate: input.workDate,
    });
  }

  /**
   * Gợi ý người điều động tới một mục tiêu (trong phạm vi người dùng): rảnh trước, rồi người đang làm ở mục tiêu
   * trong bán kính `radiusKm` (mặc định theo quy tắc, 30 km), cùng chi nhánh, cùng miền. Khoảng cách tính từ tọa độ
   * mục tiêu đang biên chế tới mục tiêu cần người (đường chim bay).
   */
  async candidates(
    a: AuthContext,
    q: {
      toSiteId: string;
      workDate: string;
      shiftTemplateId?: string;
      unitId?: string;
      q?: string;
      radiusKm?: number;
      onlyFree: boolean;
      limit: number;
    },
  ) {
    if (!a.scope.siteIds.has(q.toSiteId)) throw new ForbiddenException('Mục tiêu ngoài phạm vi của bạn');
    const target = found(
      await this.db.site.findUnique({
        where: { id: q.toSiteId },
        select: { id: true, name: true, lat: true, lng: true, orgUnitId: true },
      }),
    );
    const units = await this.db.orgUnit.findMany({ select: { id: true, parentId: true, kind: true } });
    const parent = new Map(units.map((u) => [u.id, u.parentId]));
    const regionOf = (unitId: string): string | null => {
      let cur: string | null | undefined = unitId;
      while (cur) {
        const u = units.find((x) => x.id === cur);
        if (u?.kind === 'region') return u.id;
        cur = parent.get(cur);
      }
      return null;
    };
    let subtree: string[] | null = null;
    if (q.unitId) {
      const set = new Set([q.unitId]);
      for (let grew = true; grew;) {
        grew = false;
        for (const u of units)
          if (u.parentId && set.has(u.parentId) && !set.has(u.id)) {
            set.add(u.id);
            grew = true;
          }
      }
      subtree = [...set];
    }
    const radiusKm = q.radiusKm ?? (await loadRules(this.db)).dispatchRadiusKm;
    const day = toDate(q.workDate);
    const emps = await this.db.employee.findMany({
      where: {
        AND: [
          employeeWhere({ ...a.scope, at: this.clock.now() }),
          { status: 'active' },
          subtree ? { orgUnitId: { in: subtree } } : {},
          q.q ? { OR: [{ person: { fullName: { contains: q.q } } }, { code: q.q }] } : {},
        ],
      },
      select: {
        id: true,
        title: true,
        person: { select: { fullName: true } },
        orgUnit: { select: { id: true, name: true } },
        assignments: {
          where: { fromDate: { lte: day }, OR: [{ toDate: null }, { toDate: { gte: day } }] },
          select: { site: { select: { id: true, name: true, lat: true, lng: true } } },
        },
      },
      take: 3000,
    });
    const ids = emps.map((e) => e.id);
    const [roster, disp] = await Promise.all([
      this.db.rosterEntry.findMany({
        where: { employeeId: { in: ids }, workDate: day, status: { not: 'cancelled' } },
        select: {
          employeeId: true,
          shiftTemplateId: true,
          site: { select: { id: true, name: true } },
        },
      }),
      this.db.dispatch.findMany({
        where: {
          employeeId: { in: ids },
          status: { in: ['draft', 'active'] },
          rosterEntry: { workDate: day },
        },
        select: { employeeId: true, toSite: { select: { name: true } } },
      }),
    ]);
    const rosterBy = new Map<string, (typeof roster)[number][]>();
    for (const r of roster) rosterBy.set(r.employeeId, [...(rosterBy.get(r.employeeId) ?? []), r]);
    const dispBy = new Map(disp.map((d) => [d.employeeId, d.toSite.name]));
    const tgt =
      target.lat !== null && target.lng !== null
        ? { lat: Number(target.lat), lng: Number(target.lng) }
        : null;
    const rows = emps.map((e) => {
      const sites = e.assignments.map((x) => x.site);
      const dists = sites
        .filter((x) => tgt && x.lat !== null && x.lng !== null)
        .map((x) => distanceMeters(tgt!, { lat: Number(x.lat), lng: Number(x.lng) }) / 1000);
      const ents = rosterBy.get(e.id) ?? [];
      const state: CandidateState = dispBy.has(e.id) ? 'dispatched' : ents.length ? 'busy' : 'free';
      return {
        id: e.id,
        fullName: e.person.fullName,
        title: e.title,
        orgUnit: e.orgUnit,
        branchId: e.orgUnit.id,
        regionId: regionOf(e.orgUnit.id),
        sites: sites.map((x) => ({ id: x.id, name: x.name })),
        distanceKm: dists.length ? Math.round(Math.min(...dists) * 10) / 10 : null,
        state,
        sameShift: Boolean(q.shiftTemplateId && ents.some((x) => x.shiftTemplateId === q.shiftTemplateId)),
        busyAt: ents[0]?.site.name ?? null,
        dispatchedTo: dispBy.get(e.id) ?? null,
      };
    });
    const ranked = rankCandidates(
      rows.filter((r) => !q.onlyFree || r.state === 'free'),
      { branchId: target.orgUnitId, regionId: regionOf(target.orgUnitId) },
      radiusKm,
    );
    return {
      radiusKm,
      target: { id: target.id, name: target.name, hasCoords: Boolean(tgt) },
      total: ranked.length,
      items: ranked.slice(0, q.limit).map(({ branchId: _b, regionId: _r, ...x }) => x),
    };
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
    await this.notifyDispatch('dispatch_confirmed', a, row, {});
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
    const entryDay = await this.db.rosterEntry.findUnique({
      where: { id: d.rosterEntryId },
      select: { workDate: true },
    });
    if (entryDay) await this.book.assertEditable('attendance', entryDay.workDate, null, a.user.id);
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
      await detachFromStaffRequest(tx, id);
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
    await this.notifyDispatch('dispatch_cancelled', a, row, {});
    return this.view(row);
  }

  async list(
    a: AuthContext,
    q: {
      page: number;
      pageSize: number;
      status?: 'draft' | 'active' | 'cancelled';
      view?: 'incoming' | 'outgoing' | 'to_confirm';
      /** Lọc theo ngày công (YYYY-MM-DD) và theo mục tiêu nhận hoặc nguồn. */
      from?: string;
      to?: string;
      siteId?: string;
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
    const range =
      q.from || q.to
        ? {
            fromAt: {
              ...(q.from ? { gte: vnInstant(q.from, 0) } : {}),
              ...(q.to ? { lt: vnInstant(nextDay(q.to), 0) } : {}),
            },
          }
        : {};
    const bySite = q.siteId ? { OR: [{ toSiteId: q.siteId }, { fromSiteId: q.siteId }] } : {};
    const where = { AND: [mineVisible, view, q.status ? { status: q.status } : {}, range, bySite] };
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
          shiftTemplateId: r.rosterEntry?.shiftTemplateId ?? null,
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
