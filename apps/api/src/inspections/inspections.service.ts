import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { INSPECTION_CRITERION_BY_KEY, inspectionGrade, inspectionScore, workDateOf } from '@bvsv/shared';
import { notifyEvent, officersOfSite, recipientsOf } from '@bvsv/core';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, paged, skipTake, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { STORAGE, type Storage } from '../storage/storage.js';

export interface CreateInspection {
  siteId: string;
  inspectDate: string;
  kind: 'scheduled' | 'surprise';
  note?: string;
  items: { criterionKey: string; passed: boolean | null; note?: string; photoKey?: string }[];
  violations: {
    description: string;
    severity: 'minor' | 'major' | 'critical';
    photoKey?: string;
    dueDate?: string;
  }[];
}
interface Page {
  page: number;
  pageSize: number;
}

const PHOTO_KEY = /^inspections\/\d{4}-\d{2}\/[0-9a-f-]{36}\/[A-Za-z0-9_-]{16,}\.(jpg|png)$/;

/** Kiểm tra mục tiêu (D4): phiếu chấm điểm theo checklist chuẩn, ảnh, lỗi vi phạm và theo dõi khắc phục. */
@Injectable()
export class InspectionsService {
  constructor(
    private readonly audit: AuditService,
    private readonly clock: Clock,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}
  private get db() {
    return getPrisma();
  }
  private inScope(a: AuthContext) {
    return { siteId: { in: [...a.scope.siteIds] } };
  }

  private async names(ids: (string | null)[]) {
    const list = [...new Set(ids.filter((x): x is string => !!x))];
    const rows = list.length
      ? await this.db.user.findMany({ where: { id: { in: list } }, select: { id: true, fullName: true } })
      : [];
    return new Map(rows.map((u) => [u.id, u.fullName]));
  }

  async uploadPhoto(a: AuthContext, img: { buf: Buffer; ext: 'jpg' | 'png'; contentType: string }) {
    const month = workDateOf(this.clock.now()).slice(0, 7);
    const photoKey = `inspections/${month}/${a.user.id}/${randomBytes(12).toString('base64url')}.${img.ext}`;
    await this.storage.put(photoKey, img.buf, img.contentType);
    return { photoKey };
  }

  /** Ảnh xem được nếu do mình tải lên hoặc gắn với phiếu/lỗi của mục tiêu trong phạm vi. */
  async readPhoto(a: AuthContext, key: string) {
    if (!PHOTO_KEY.test(key)) return null;
    if (!key.split('/')[2]?.startsWith(a.user.id)) {
      const scope = [...a.scope.siteIds];
      const [item, vio] = await Promise.all([
        this.db.siteInspectionItem.findFirst({
          where: { photoKey: key, inspection: { siteId: { in: scope } } },
          select: { id: true },
        }),
        this.db.inspectionViolation.findFirst({
          where: { photoKey: key, siteId: { in: scope } },
          select: { id: true },
        }),
      ]);
      if (!item && !vio) return null;
    }
    return this.storage.get(key);
  }

  private checkKey(a: AuthContext, k?: string) {
    if (!k) return null;
    if (!PHOTO_KEY.test(k)) throw new BadRequestException('Khóa ảnh không hợp lệ');
    return k;
  }

  async create(a: AuthContext, input: CreateInspection, ip?: string) {
    if (!a.scope.siteIds.has(input.siteId)) found(null, 'Không tìm thấy mục tiêu');
    const seen = new Set<string>();
    const items = input.items.map((i) => {
      const c = INSPECTION_CRITERION_BY_KEY.get(i.criterionKey);
      if (!c) throw new BadRequestException(`Tiêu chí không hợp lệ: ${i.criterionKey}`);
      if (seen.has(c.key)) throw new BadRequestException(`Trùng tiêu chí: ${c.key}`);
      seen.add(c.key);
      return { ...i, weight: c.weight, photoKey: this.checkKey(a, i.photoKey) };
    });
    const score = inspectionScore(items);
    const row = await this.db.$transaction(async (tx) => {
      const insp = await tx.siteInspection.create({
        data: {
          siteId: input.siteId,
          inspectDate: toDate(input.inspectDate),
          kind: input.kind,
          inspectorUserId: a.user.id,
          score,
          note: input.note ?? null,
          createdAt: this.clock.now(),
          items: {
            create: items.map((i) => ({
              criterionKey: i.criterionKey,
              weight: i.weight,
              passed: i.passed,
              note: i.note ?? null,
              photoKey: i.photoKey,
            })),
          },
          violations: {
            create: input.violations.map((v) => ({
              siteId: input.siteId,
              description: v.description,
              severity: v.severity,
              photoKey: this.checkKey(a, v.photoKey),
              dueDate: v.dueDate ? toDate(v.dueDate) : null,
              createdAt: this.clock.now(),
            })),
          },
        },
        select: { id: true },
      });
      return insp;
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'inspection.create',
      entity: 'site_inspection',
      entityId: row.id,
      after: { siteId: input.siteId, score, violations: input.violations.length },
      ip,
    });
    const now = this.clock.now();
    await notifyEvent(
      getPrisma(),
      [officersOfSite(getPrisma(), input.siteId, now), recipientsOf(getPrisma(), input.siteId, 2, now)],
      a.user.id,
      {
        event: 'inspection_created',
        refId: row.id,
        siteId: input.siteId,
        message: `${score} điểm${input.violations.length ? `, ${input.violations.length} lỗi cần khắc phục` : ''}.`,
        actorName: a.user.fullName,
      },
    );
    return this.get(a, row.id);
  }

  /** Mục tiêu đang hoạt động quá 30 ngày chưa được kiểm tra (khớp badge menu). */
  async staleSites(a: AuthContext) {
    const since = new Date(this.clock.now().getTime() + 7 * 3_600_000 - 30 * 86_400_000);
    const sites = await this.db.site.findMany({
      where: {
        id: { in: [...a.scope.siteIds] },
        isActive: true,
        NOT: { inspections: { some: { inspectDate: { gte: toDate(since.toISOString().slice(0, 10)) } } } },
      },
      select: {
        id: true,
        code: true,
        name: true,
        inspections: { select: { inspectDate: true }, orderBy: { inspectDate: 'desc' }, take: 1 },
      },
      orderBy: { name: 'asc' },
      take: 500,
    });
    return {
      items: sites.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        lastInspectDate: s.inspections[0]?.inspectDate.toISOString().slice(0, 10) ?? null,
      })),
    };
  }

  async list(a: AuthContext, q: Page & { siteId?: string; from?: string; to?: string }) {
    if (q.siteId && !a.scope.siteIds.has(q.siteId)) found(null, 'Không tìm thấy mục tiêu');
    const where = {
      AND: [
        q.siteId ? { siteId: q.siteId } : this.inScope(a),
        q.from || q.to
          ? {
              inspectDate: {
                ...(q.from ? { gte: toDate(q.from) } : {}),
                ...(q.to ? { lte: toDate(q.to) } : {}),
              },
            }
          : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.db.siteInspection.findMany({
        where,
        include: { site: { select: { name: true, code: true } }, violations: { select: { status: true } } },
        orderBy: [{ inspectDate: 'desc' }, { createdAt: 'desc' }],
        ...skipTake(q),
      }),
      this.db.siteInspection.count({ where }),
    ]);
    const users = await this.names(rows.map((r) => r.inspectorUserId));
    return paged(
      rows.map((r) => {
        const score = Number(r.score);
        return {
          id: r.id,
          siteId: r.siteId,
          siteName: r.site.name,
          siteCode: r.site.code,
          inspectDate: fromDate(r.inspectDate),
          kind: r.kind,
          inspectorName: users.get(r.inspectorUserId) ?? null,
          score,
          grade: inspectionGrade(score),
          violationCount: r.violations.length,
          openViolations: r.violations.filter((v) => v.status !== 'verified').length,
        };
      }),
      total,
      q,
    );
  }

  async get(a: AuthContext, id: string) {
    const r = found(
      await this.db.siteInspection.findFirst({
        where: { AND: [{ id }, this.inScope(a)] },
        include: {
          site: { select: { name: true, code: true } },
          items: true,
          violations: { orderBy: { createdAt: 'asc' } },
        },
      }),
      'Không tìm thấy phiếu kiểm tra',
    );
    const users = await this.names([r.inspectorUserId]);
    const score = Number(r.score);
    return {
      id: r.id,
      siteId: r.siteId,
      siteName: r.site.name,
      siteCode: r.site.code,
      inspectDate: fromDate(r.inspectDate),
      kind: r.kind,
      inspectorName: users.get(r.inspectorUserId) ?? null,
      score,
      grade: inspectionGrade(score),
      note: r.note,
      items: r.items.map((i) => ({
        criterionKey: i.criterionKey,
        label: INSPECTION_CRITERION_BY_KEY.get(i.criterionKey)?.label ?? i.criterionKey,
        weight: i.weight,
        passed: i.passed,
        note: i.note,
        photoKey: i.photoKey,
      })),
      violations: await this.violationViews(r.violations),
    };
  }

  private async violationViews(
    rows: {
      id: string;
      inspectionId: string;
      siteId: string;
      description: string;
      severity: string;
      photoKey: string | null;
      dueDate: Date | null;
      status: string;
      fixNote: string | null;
      fixedBy: string | null;
      fixedAt: Date | null;
      verifiedBy: string | null;
      verifiedAt: Date | null;
    }[],
    sites?: Map<string, string>,
  ) {
    const users = await this.names(rows.flatMap((v) => [v.fixedBy, v.verifiedBy]));
    const today = workDateOf(this.clock.now());
    return rows.map((v) => {
      const dueDate = fromDate(v.dueDate);
      return {
        id: v.id,
        inspectionId: v.inspectionId,
        siteId: v.siteId,
        siteName: sites?.get(v.siteId) ?? null,
        description: v.description,
        severity: v.severity,
        photoKey: v.photoKey,
        dueDate,
        overdue: v.status === 'open' && !!dueDate && dueDate < today,
        status: v.status,
        fixNote: v.fixNote,
        fixedByName: v.fixedBy ? (users.get(v.fixedBy) ?? null) : null,
        fixedAt: v.fixedAt?.toISOString() ?? null,
        verifiedByName: v.verifiedBy ? (users.get(v.verifiedBy) ?? null) : null,
        verifiedAt: v.verifiedAt?.toISOString() ?? null,
      };
    });
  }

  async listViolations(
    a: AuthContext,
    q: Page & { siteId?: string; status?: 'open' | 'fixed' | 'verified'; overdue?: 'true' },
  ) {
    if (q.siteId && !a.scope.siteIds.has(q.siteId)) found(null, 'Không tìm thấy mục tiêu');
    const today = toDate(workDateOf(this.clock.now()));
    const where = {
      AND: [
        q.siteId ? { siteId: q.siteId } : this.inScope(a),
        q.status ? { status: q.status } : {},
        q.overdue ? { status: 'open' as const, dueDate: { lt: today } } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.db.inspectionViolation.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        ...skipTake(q),
      }),
      this.db.inspectionViolation.count({ where }),
    ]);
    const sites = await this.db.site.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.siteId))] } },
      select: { id: true, name: true },
    });
    return paged(await this.violationViews(rows, new Map(sites.map((s) => [s.id, s.name]))), total, q);
  }

  private async violation(a: AuthContext, id: string) {
    return found(
      await this.db.inspectionViolation.findFirst({ where: { AND: [{ id }, this.inScope(a)] } }),
      'Không tìm thấy lỗi vi phạm',
    );
  }

  /** Đơn vị báo đã khắc phục (kèm ghi chú). */
  async fix(a: AuthContext, id: string, note: string, ip?: string) {
    const v = await this.violation(a, id);
    const upd = await this.db.inspectionViolation.updateMany({
      where: { id, status: 'open' },
      data: { status: 'fixed', fixNote: note, fixedBy: a.user.id, fixedAt: this.clock.now() },
    });
    if (upd.count !== 1) throw new ConflictException('Lỗi này đã được báo khắc phục');
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'inspection.violation.fix',
      entity: 'inspection_violation',
      entityId: id,
      after: { siteId: v.siteId },
      ip,
    });
    return this.one(a, id);
  }

  /** Người kiểm tra xác nhận đã khắc phục xong (người báo khắc phục không tự xác nhận). */
  async verify(a: AuthContext, id: string, ip?: string) {
    const v = await this.violation(a, id);
    if (v.fixedBy === a.user.id)
      throw new ConflictException('Người báo khắc phục không tự xác nhận; cần người khác kiểm tra lại');
    const upd = await this.db.inspectionViolation.updateMany({
      where: { id, status: 'fixed' },
      data: { status: 'verified', verifiedBy: a.user.id, verifiedAt: this.clock.now() },
    });
    if (upd.count !== 1) throw new ConflictException('Lỗi chưa được báo khắc phục hoặc đã xác nhận');
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'inspection.violation.verify',
      entity: 'inspection_violation',
      entityId: id,
      after: { siteId: v.siteId },
      ip,
    });
    return this.one(a, id);
  }

  private async one(a: AuthContext, id: string) {
    return (await this.violationViews([await this.violation(a, id)]))[0];
  }
}
