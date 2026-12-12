import { ConflictException, Injectable } from '@nestjs/common';
import { notifyEvent, officersOfSite, recipientsOf } from '@bvsv/core';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, paged, skipTake, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';

type Sev = 'minor' | 'major' | 'critical';
interface ListQ {
  page: number;
  pageSize: number;
  siteId?: string;
  status?: 'open' | 'handling' | 'closed';
  from?: string;
  to?: string;
}

/** Phản ánh khách hàng, sự cố an ninh, khen thưởng (D4). Mọi truy vấn qua phạm vi mục tiêu của người dùng. */
@Injectable()
export class QualityService {
  constructor(
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}
  private get db() {
    return getPrisma();
  }
  private siteWhere(a: AuthContext, siteId?: string) {
    if (siteId && !a.scope.siteIds.has(siteId)) found(null, 'Không tìm thấy mục tiêu');
    return siteId ? { siteId } : { siteId: { in: [...a.scope.siteIds] } };
  }
  private range(field: string, q: ListQ) {
    return q.from || q.to
      ? { [field]: { ...(q.from ? { gte: toDate(q.from) } : {}), ...(q.to ? { lte: toDate(q.to) } : {}) } }
      : {};
  }
  private inSite(a: AuthContext, siteId: string) {
    if (!a.scope.siteIds.has(siteId)) found(null, 'Không tìm thấy mục tiêu');
  }
  private async names(ids: (string | null)[]) {
    const list = [...new Set(ids.filter((x): x is string => !!x))];
    const rows = list.length
      ? await this.db.user.findMany({ where: { id: { in: list } }, select: { id: true, fullName: true } })
      : [];
    return new Map(rows.map((u) => [u.id, u.fullName]));
  }
  private async log(a: AuthContext, action: string, entity: string, entityId: string, ip?: string) {
    await this.audit.append({ actorUserId: a.user.id, action, entity, entityId, ip });
  }

  // ---- Phản ánh khách hàng ----
  /** Báo cán bộ mục tiêu (cấp 1), hành chính chi nhánh (cấp 2) và người lập khi phản ánh/sự cố/khen thưởng có thay đổi. */
  private async notifyQuality(
    event: string,
    a: AuthContext,
    refId: string,
    siteId: string,
    opts: { createdBy?: string | null; message?: string; to?: 'all' | 'creator' } = {},
  ): Promise<void> {
    const now = this.clock.now();
    await notifyEvent(
      getPrisma(),
      opts.to === 'creator'
        ? [opts.createdBy ? [opts.createdBy] : []]
        : [
            officersOfSite(getPrisma(), siteId, now),
            recipientsOf(getPrisma(), siteId, 2, now),
            opts.createdBy ? [opts.createdBy] : [],
          ],
      a.user.id,
      {
        event,
        refId,
        siteId,
        actorName: a.user.fullName,
        ...(opts.message ? { message: opts.message } : {}),
      },
    );
  }

  private async complaintView(
    rows: {
      id: string;
      siteId: string;
      receivedOn: Date;
      reporter: string | null;
      content: string;
      severity: string;
      status: string;
      handlingNote: string | null;
      resolution: string | null;
      closedAt: Date | null;
      createdAt: Date;
      createdBy: string;
      closedBy: string | null;
      site: { name: string };
    }[],
  ) {
    const users = await this.names(rows.flatMap((r) => [r.createdBy, r.closedBy]));
    const now = this.clock.now().getTime();
    return rows.map((r) => ({
      id: r.id,
      siteId: r.siteId,
      siteName: r.site.name,
      receivedOn: fromDate(r.receivedOn),
      reporter: r.reporter,
      content: r.content,
      severity: r.severity,
      status: r.status,
      handlingNote: r.handlingNote,
      resolution: r.resolution,
      createdByName: users.get(r.createdBy) ?? null,
      closedByName: r.closedBy ? (users.get(r.closedBy) ?? null) : null,
      closedAt: r.closedAt?.toISOString() ?? null,
      /** Chưa tiếp nhận quá 24 giờ kể từ lúc ghi nhận. */
      stale: r.status === 'open' && now - r.createdAt.getTime() > 24 * 3600_000,
    }));
  }

  async addComplaint(
    a: AuthContext,
    i: { siteId: string; receivedOn: string; reporter?: string; content: string; severity: Sev },
    ip?: string,
  ) {
    this.inSite(a, i.siteId);
    const row = await this.db.customerComplaint.create({
      data: {
        siteId: i.siteId,
        receivedOn: toDate(i.receivedOn),
        reporter: i.reporter ?? null,
        content: i.content,
        severity: i.severity,
        createdBy: a.user.id,
        createdAt: this.clock.now(),
      },
      include: { site: { select: { name: true } } },
    });
    await this.log(a, 'complaint.create', 'customer_complaint', row.id, ip);
    await this.notifyQuality('complaint_created', a, row.id, row.siteId);
    return (await this.complaintView([row]))[0];
  }

  async listComplaints(a: AuthContext, q: ListQ) {
    const where = {
      AND: [this.siteWhere(a, q.siteId), q.status ? { status: q.status } : {}, this.range('receivedOn', q)],
    };
    const [rows, total] = await Promise.all([
      this.db.customerComplaint.findMany({
        where,
        include: { site: { select: { name: true } } },
        orderBy: [{ receivedOn: 'desc' }, { createdAt: 'desc' }],
        ...skipTake(q),
      }),
      this.db.customerComplaint.count({ where }),
    ]);
    return paged(await this.complaintView(rows), total, q);
  }

  private async complaint(a: AuthContext, id: string) {
    return found(
      await this.db.customerComplaint.findFirst({
        where: { AND: [{ id }, this.siteWhere(a)] },
        include: { site: { select: { name: true } } },
      }),
      'Không tìm thấy phản ánh',
    );
  }

  /** Tiếp nhận: chuyển open -> handling kèm hướng xử lý. */
  async handleComplaint(a: AuthContext, id: string, note: string, ip?: string) {
    await this.complaint(a, id);
    const u = await this.db.customerComplaint.updateMany({
      where: { id, status: 'open' },
      data: { status: 'handling', handlingNote: note },
    });
    if (u.count !== 1) throw new ConflictException('Phản ánh đã được tiếp nhận');
    await this.log(a, 'complaint.handle', 'customer_complaint', id, ip);
    const c = await this.complaint(a, id);
    await this.notifyQuality('complaint_updated', a, id, c.siteId, {
      createdBy: c.createdBy,
      message: 'Đã tiếp nhận xử lý.',
    });
    return (await this.complaintView([c]))[0];
  }

  async closeComplaint(a: AuthContext, id: string, resolution: string, ip?: string) {
    await this.complaint(a, id);
    const u = await this.db.customerComplaint.updateMany({
      where: { id, status: { in: ['open', 'handling'] } },
      data: { status: 'closed', resolution, closedBy: a.user.id, closedAt: this.clock.now() },
    });
    if (u.count !== 1) throw new ConflictException('Phản ánh đã đóng');
    await this.log(a, 'complaint.close', 'customer_complaint', id, ip);
    const c = await this.complaint(a, id);
    await this.notifyQuality('complaint_updated', a, id, c.siteId, {
      createdBy: c.createdBy,
      message: 'Đã đóng phản ánh.',
    });
    return (await this.complaintView([c]))[0];
  }

  // ---- Sự cố an ninh ----
  private async incidentView(
    rows: {
      id: string;
      siteId: string;
      occurredAt: Date;
      category: string;
      severity: string;
      description: string;
      action: string | null;
      status: string;
      resolution: string | null;
      closedAt: Date | null;
      createdBy: string;
      closedBy: string | null;
      site: { name: string };
    }[],
  ) {
    const users = await this.names(rows.flatMap((r) => [r.createdBy, r.closedBy]));
    return rows.map((r) => ({
      id: r.id,
      siteId: r.siteId,
      siteName: r.site.name,
      occurredAt: r.occurredAt.toISOString(),
      category: r.category,
      severity: r.severity,
      description: r.description,
      action: r.action,
      status: r.status,
      resolution: r.resolution,
      createdByName: users.get(r.createdBy) ?? null,
      closedByName: r.closedBy ? (users.get(r.closedBy) ?? null) : null,
      closedAt: r.closedAt?.toISOString() ?? null,
    }));
  }

  async addIncident(
    a: AuthContext,
    i: {
      siteId: string;
      occurredAt: string;
      category: 'theft' | 'fire' | 'intrusion' | 'fight' | 'accident' | 'property_damage' | 'other';
      severity: Sev;
      description: string;
      action?: string;
    },
    ip?: string,
  ) {
    this.inSite(a, i.siteId);
    const row = await this.db.securityIncident.create({
      data: {
        siteId: i.siteId,
        occurredAt: new Date(i.occurredAt),
        category: i.category,
        severity: i.severity,
        description: i.description,
        action: i.action ?? null,
        createdBy: a.user.id,
        createdAt: this.clock.now(),
      },
      include: { site: { select: { name: true } } },
    });
    await this.log(a, 'incident.create', 'security_incident', row.id, ip);
    await this.notifyQuality('incident_created', a, row.id, row.siteId);
    return (await this.incidentView([row]))[0];
  }

  async listIncidents(a: AuthContext, q: ListQ) {
    const where = {
      AND: [this.siteWhere(a, q.siteId), q.status ? { status: q.status } : {}, this.range('occurredAt', q)],
    };
    const [rows, total] = await Promise.all([
      this.db.securityIncident.findMany({
        where,
        include: { site: { select: { name: true } } },
        orderBy: [{ occurredAt: 'desc' }],
        ...skipTake(q),
      }),
      this.db.securityIncident.count({ where }),
    ]);
    return paged(await this.incidentView(rows), total, q);
  }

  async closeIncident(a: AuthContext, id: string, resolution: string, ip?: string) {
    found(
      await this.db.securityIncident.findFirst({ where: { AND: [{ id }, this.siteWhere(a)] } }),
      'Không tìm thấy sự cố',
    );
    const u = await this.db.securityIncident.updateMany({
      where: { id, status: { not: 'closed' } },
      data: { status: 'closed', resolution, closedBy: a.user.id, closedAt: this.clock.now() },
    });
    if (u.count !== 1) throw new ConflictException('Sự cố đã đóng');
    await this.log(a, 'incident.close', 'security_incident', id, ip);
    const row = await this.db.securityIncident.findFirstOrThrow({
      where: { id },
      include: { site: { select: { name: true } } },
    });
    await this.notifyQuality('incident_updated', a, id, row.siteId, {
      createdBy: row.createdBy,
      message: 'Đã đóng sự cố.',
    });
    return (await this.incidentView([row]))[0];
  }

  // ---- Thi đua khen thưởng ----
  async addCommendation(
    a: AuthContext,
    i: {
      siteId: string;
      employeeId?: string;
      awardedOn: string;
      title: string;
      reason?: string;
      amount?: number;
    },
    ip?: string,
  ) {
    this.inSite(a, i.siteId);
    if (i.employeeId)
      found(await this.db.employee.findUnique({ where: { id: i.employeeId } }), 'Không tìm thấy nhân viên');
    const row = await this.db.commendation.create({
      data: {
        siteId: i.siteId,
        employeeId: i.employeeId ?? null,
        awardedOn: toDate(i.awardedOn),
        title: i.title,
        reason: i.reason ?? null,
        amount: i.amount ?? null,
        createdBy: a.user.id,
        createdAt: this.clock.now(),
      },
    });
    await this.log(a, 'commendation.create', 'commendation', row.id, ip);
    await this.notifyQuality('commendation_created', a, row.id, row.siteId, { message: i.title });
    return (
      (await this.listCommendations(a, { page: 1, pageSize: 1, siteId: i.siteId })).items.find(
        (c) => c.id === row.id,
      ) ?? { id: row.id }
    );
  }

  async listCommendations(a: AuthContext, q: ListQ) {
    const where = { AND: [this.siteWhere(a, q.siteId), this.range('awardedOn', q)] };
    const [rows, total] = await Promise.all([
      this.db.commendation.findMany({
        where,
        include: {
          site: { select: { name: true } },
          employee: { select: { person: { select: { fullName: true } } } },
        },
        orderBy: [{ awardedOn: 'desc' }, { createdAt: 'desc' }],
        ...skipTake(q),
      }),
      this.db.commendation.count({ where }),
    ]);
    return paged(
      rows.map((r) => ({
        id: r.id,
        siteId: r.siteId,
        siteName: r.site.name,
        employeeId: r.employeeId,
        employeeName: r.employee?.person.fullName ?? null,
        awardedOn: fromDate(r.awardedOn),
        title: r.title,
        reason: r.reason,
        amount: r.amount === null ? null : Number(r.amount),
      })),
      total,
      q,
    );
  }
}
