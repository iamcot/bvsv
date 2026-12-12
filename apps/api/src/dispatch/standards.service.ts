import { BadRequestException, Injectable } from '@nestjs/common';
import { workDateOf } from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { found, fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { siteWhere } from '../scope/scope-where.js';

export interface StandardInput {
  minAge?: number | null;
  maxAge?: number | null;
  minHeightCm?: number | null;
  minExperienceMonths?: number | null;
  requiredCertTypeIds?: string[];
  note?: string | null;
  enforcement?: 'block' | 'warn';
}
export interface Unmet {
  code: 'age' | 'height' | 'experience' | 'certificate';
  label: string;
  detail: string;
}
export interface StandardCheck {
  ok: boolean;
  unmet: Unmet[];
  enforcement: 'block' | 'warn' | null;
}

const ageAt = (dob: Date, on: string): number => {
  const d = new Date(`${on}T00:00:00Z`);
  let age = d.getUTCFullYear() - dob.getUTCFullYear();
  if (
    d.getUTCMonth() < dob.getUTCMonth() ||
    (d.getUTCMonth() === dob.getUTCMonth() && d.getUTCDate() < dob.getUTCDate())
  )
    age--;
  return age;
};

/** Tiêu chuẩn khách hàng với nhân sự theo mục tiêu (D2) và kiểm tra khi điều động. */
@Injectable()
export class StandardsService {
  constructor(private readonly audit: AuditService) {}
  private get db() {
    return getPrisma();
  }

  view(siteId: string, s: Awaited<ReturnType<StandardsService['raw']>>) {
    return {
      siteId,
      minAge: s?.minAge ?? null,
      maxAge: s?.maxAge ?? null,
      minHeightCm: s?.minHeightCm ?? null,
      minExperienceMonths: s?.minExperienceMonths ?? null,
      requiredCertTypeIds: (s?.requiredCertTypeIds as string[] | undefined) ?? [],
      note: s?.note ?? null,
      enforcement: s?.enforcement ?? 'warn',
      configured: Boolean(s),
      updatedAt: s?.updatedAt.toISOString() ?? null,
    };
  }
  private raw(siteId: string) {
    return this.db.siteStandard.findUnique({ where: { siteId } });
  }

  async get(a: AuthContext, siteId: string) {
    found(
      await this.db.site.findFirst({
        where: { AND: [{ id: siteId }, siteWhere(a.scope)] },
        select: { id: true },
      }),
    );
    return this.view(siteId, await this.raw(siteId));
  }

  async put(a: AuthContext, siteId: string, i: StandardInput, ip?: string) {
    found(
      await this.db.site.findFirst({
        where: { AND: [{ id: siteId }, siteWhere(a.scope)] },
        select: { id: true },
      }),
    );
    if (i.minAge != null && i.maxAge != null && i.maxAge < i.minAge)
      throw new BadRequestException('Tuổi tối đa nhỏ hơn tuổi tối thiểu');
    const ids = [...new Set(i.requiredCertTypeIds ?? [])];
    if (ids.length && (await this.db.certificateType.count({ where: { id: { in: ids } } })) !== ids.length)
      throw new BadRequestException('Có loại chứng chỉ không tồn tại');
    const data = {
      minAge: i.minAge ?? null,
      maxAge: i.maxAge ?? null,
      minHeightCm: i.minHeightCm ?? null,
      minExperienceMonths: i.minExperienceMonths ?? null,
      requiredCertTypeIds: ids,
      note: i.note?.trim() || null,
      enforcement: i.enforcement ?? 'warn',
      updatedBy: a.user.id,
    };
    const before = await this.raw(siteId);
    const row = await this.db.siteStandard.upsert({
      where: { siteId },
      create: { siteId, ...data },
      update: data,
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'site.standard.update',
      entity: 'site',
      entityId: siteId,
      before: before ? this.view(siteId, before) : null,
      after: this.view(siteId, row),
      ip,
    });
    return this.view(siteId, row);
  }

  /**
   * Kiểm tra nhân viên có đạt tiêu chuẩn của mục tiêu vào ngày `on` (mặc định hôm nay). Thiếu dữ liệu để kiểm tra
   * (ngày sinh, chiều cao) tính là chưa đạt kèm ghi chú "chưa có dữ liệu". Không có tiêu chuẩn → luôn đạt.
   */
  async check(employeeId: string, siteId: string, on?: string): Promise<StandardCheck> {
    const std = await this.raw(siteId);
    if (!std) return { ok: true, unmet: [], enforcement: null };
    const day = on ?? workDateOf(new Date());
    const emp = found(
      await this.db.employee.findUnique({ where: { id: employeeId }, include: empInclude }),
      'Không tìm thấy nhân viên',
    );
    const names = await this.certNames(std.requiredCertTypeIds as string[]);
    const unmet = evaluate(std, emp, day, names);
    return { ok: unmet.length === 0, unmet, enforcement: std.enforcement };
  }

  private async certNames(ids: string[]) {
    if (!ids.length) return new Map<string, string>();
    const types = await this.db.certificateType.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(types.map((t) => [t.id, t.name]));
  }

  /** Nhân viên đang làm tại mục tiêu hôm nay: biên chế (assignment còn hiệu lực) hoặc điều động đang hiệu lực. */
  async staffBySite(siteIds: string[], day: string) {
    const d = toDate(day);
    const [asg, dis] = await Promise.all([
      this.db.assignment.findMany({
        where: {
          siteId: { in: siteIds },
          fromDate: { lte: d },
          OR: [{ toDate: null }, { toDate: { gte: d } }],
          employee: { status: 'active' },
        },
        select: { siteId: true, employeeId: true },
      }),
      this.db.dispatch.findMany({
        where: {
          toSiteId: { in: siteIds },
          status: 'active',
          fromAt: { lte: new Date() },
          toAt: { gt: new Date() },
          employee: { status: 'active' },
        },
        select: { toSiteId: true, employeeId: true },
      }),
    ]);
    const by = new Map<string, Set<string>>();
    for (const r of [...asg, ...dis.map((x) => ({ siteId: x.toSiteId, employeeId: x.employeeId }))]) {
      if (!by.has(r.siteId)) by.set(r.siteId, new Set());
      by.get(r.siteId)!.add(r.employeeId);
    }
    return by;
  }

  /**
   * Tổng hợp theo mục tiêu trong phạm vi: tiêu chuẩn đang áp dụng, số người đang làm, số người chưa đạt.
   * `configured` chỉ lấy mục tiêu đã đặt tiêu chuẩn; `onlyUnmet` chỉ lấy mục tiêu có người chưa đạt.
   */
  async overview(
    a: AuthContext,
    q: { customerId?: string; unitId?: string; configured?: boolean; onlyUnmet?: boolean },
  ) {
    const day = workDateOf(new Date());
    const sites = await this.db.site.findMany({
      where: {
        AND: [
          siteWhere(a.scope),
          { isActive: true, isTest: false },
          q.customerId ? { customerId: q.customerId } : {},
          q.unitId ? { orgUnitId: q.unitId } : {},
          q.configured || q.onlyUnmet ? { standard: { isNot: null } } : {},
        ],
      },
      orderBy: [{ customer: { name: 'asc' } }, { name: 'asc' }],
      include: {
        customer: { select: { id: true, name: true } },
        orgUnit: { select: { id: true, name: true } },
        standard: true,
      },
    });
    const staff = await this.staffBySite(
      sites.map((s) => s.id),
      day,
    );
    const empIds = [...new Set([...staff.values()].flatMap((v) => [...v]))];
    const withStd = new Set(sites.filter((s) => s.standard).map((s) => s.id));
    const needed = new Set([...withStd].flatMap((id) => [...(staff.get(id) ?? [])]));
    const emps = new Map(
      (
        await this.db.employee.findMany({
          where: { id: { in: empIds.filter((i) => needed.has(i)) } },
          include: empInclude,
        })
      ).map((e) => [e.id, e]),
    );
    const typeIds = [
      ...new Set(sites.flatMap((s) => (s.standard?.requiredCertTypeIds as string[] | undefined) ?? [])),
    ];
    const names = await this.certNames(typeIds);
    const items = sites.map((s) => {
      const view = this.view(s.id, s.standard);
      const ids = [...(staff.get(s.id) ?? [])];
      const unmet = s.standard
        ? ids.filter((i) => {
            const e = emps.get(i);
            return e && evaluate(s.standard!, e, day, names).length > 0;
          }).length
        : 0;
      return {
        siteId: s.id,
        siteCode: s.code,
        siteName: s.name,
        customerId: s.customer.id,
        customerName: s.customer.name,
        unitId: s.orgUnit.id,
        unitName: s.orgUnit.name,
        standard: view,
        chips: chips(view, names),
        guards: ids.length,
        unmetCount: unmet,
      };
    });
    return {
      day,
      items: q.onlyUnmet ? items.filter((i) => i.unmetCount > 0) : items,
      totalUnmet: items.reduce((n, i) => n + i.unmetCount, 0),
    };
  }

  /** Danh sách nhân viên đang làm tại mục tiêu chưa đạt tiêu chuẩn, kèm lý do. */
  async unmetStaff(a: AuthContext, siteId: string) {
    found(
      await this.db.site.findFirst({
        where: { AND: [{ id: siteId }, siteWhere(a.scope)] },
        select: { id: true },
      }),
    );
    const std = await this.raw(siteId);
    const day = workDateOf(new Date());
    if (!std) return { day, enforcement: null, items: [] };
    const ids = [...((await this.staffBySite([siteId], day)).get(siteId) ?? [])];
    const emps = await this.db.employee.findMany({
      where: { id: { in: ids } },
      include: { ...empInclude, orgUnit: { select: { name: true } } },
    });
    const names = await this.certNames(std.requiredCertTypeIds as string[]);
    const items = emps
      .map((e) => ({
        employeeId: e.id,
        code: e.code,
        fullName: e.person.fullName,
        unitName: e.orgUnit.name,
        unmet: evaluate(std, e, day, names),
      }))
      .filter((r) => r.unmet.length)
      .sort((x, y) => x.fullName.localeCompare(y.fullName, 'vi'));
    return { day, enforcement: std.enforcement, items };
  }

  /** Tiêu chuẩn mặc định toàn công ty: chỉ là giá trị gợi ý khi lập tiêu chuẩn cho mục tiêu mới (Q22). */
  async getDefault() {
    const row = await this.db.setting.findUnique({ where: { key: DEFAULT_KEY } });
    const v = (row?.value ?? {}) as Partial<StandardInput>;
    return {
      minAge: v.minAge ?? null,
      maxAge: v.maxAge ?? null,
      minHeightCm: v.minHeightCm ?? null,
      minExperienceMonths: v.minExperienceMonths ?? null,
      requiredCertTypeIds: v.requiredCertTypeIds ?? [],
      note: v.note ?? null,
      enforcement: v.enforcement ?? 'warn',
      configured: Boolean(row),
    };
  }

  async putDefault(a: AuthContext, i: StandardInput, ip?: string) {
    if (i.minAge != null && i.maxAge != null && i.maxAge < i.minAge)
      throw new BadRequestException('Tuổi tối đa nhỏ hơn tuổi tối thiểu');
    const ids = [...new Set(i.requiredCertTypeIds ?? [])];
    if (ids.length && (await this.db.certificateType.count({ where: { id: { in: ids } } })) !== ids.length)
      throw new BadRequestException('Có loại chứng chỉ không tồn tại');
    const value = {
      minAge: i.minAge ?? null,
      maxAge: i.maxAge ?? null,
      minHeightCm: i.minHeightCm ?? null,
      minExperienceMonths: i.minExperienceMonths ?? null,
      requiredCertTypeIds: ids,
      note: i.note?.trim() || null,
      enforcement: i.enforcement ?? 'warn',
    };
    const before = await this.getDefault();
    await this.db.setting.upsert({
      where: { key: DEFAULT_KEY },
      create: { key: DEFAULT_KEY, value, updatedBy: a.user.id },
      update: { value, updatedBy: a.user.id },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'site.standard.default.update',
      entity: 'setting',
      entityId: DEFAULT_KEY,
      before,
      after: value,
      ip,
    });
    return this.getDefault();
  }
}

const DEFAULT_KEY = 'standards.default';

const empInclude = {
  person: { select: { fullName: true, dob: true, heightCm: true } },
  periods: { select: { startDate: true, endDate: true } },
  certificates: { select: { typeId: true, expiresOn: true } },
} as const;

interface StdRow {
  minAge: number | null;
  maxAge: number | null;
  minHeightCm: number | null;
  minExperienceMonths: number | null;
  requiredCertTypeIds: unknown;
}
interface EmpRow {
  person: { dob: Date | null; heightCm: number | null };
  periods: { startDate: Date; endDate: Date | null }[];
  certificates: { typeId: string; expiresOn: Date | null }[];
}

/** Các tiêu chuẩn đang áp dụng, dạng nhãn ngắn cho giao diện. */
function chips(v: ReturnType<StandardsService['view']>, names: Map<string, string>): string[] {
  const out: string[] = [];
  if (v.minAge != null || v.maxAge != null) out.push(`Tuổi ${v.minAge ?? '…'}–${v.maxAge ?? '…'}`);
  if (v.minHeightCm != null) out.push(`Cao ≥ ${v.minHeightCm} cm`);
  if (v.minExperienceMonths != null) out.push(`Kinh nghiệm ≥ ${v.minExperienceMonths} tháng`);
  for (const id of v.requiredCertTypeIds) out.push(names.get(id) ?? 'Chứng chỉ');
  return out;
}

/** Hàm thuần kiểm tra một nhân viên với một tiêu chuẩn; dùng chung cho kiểm tra điều động và tổng hợp. */
function evaluate(std: StdRow, emp: EmpRow, day: string, certNames: Map<string, string>): Unmet[] {
  const unmet: Unmet[] = [];
  if (std.minAge != null || std.maxAge != null) {
    const dob = emp.person.dob;
    if (!dob) unmet.push({ code: 'age', label: 'Độ tuổi', detail: 'Chưa có ngày sinh' });
    else {
      const age = ageAt(dob, day);
      if ((std.minAge != null && age < std.minAge) || (std.maxAge != null && age > std.maxAge))
        unmet.push({
          code: 'age',
          label: 'Độ tuổi',
          detail: `${age} tuổi, yêu cầu ${std.minAge ?? '…'}–${std.maxAge ?? '…'}`,
        });
    }
  }
  if (std.minHeightCm != null) {
    const h = emp.person.heightCm;
    if (h == null) unmet.push({ code: 'height', label: 'Chiều cao', detail: 'Chưa có chiều cao' });
    else if (h < std.minHeightCm)
      unmet.push({
        code: 'height',
        label: 'Chiều cao',
        detail: `${h} cm, yêu cầu tối thiểu ${std.minHeightCm} cm`,
      });
  }
  if (std.minExperienceMonths != null) {
    const end = toDate(day).getTime();
    const days = emp.periods.reduce((n, p) => {
      const to = Math.min(p.endDate?.getTime() ?? end, end);
      return n + Math.max(0, to - p.startDate.getTime()) / 86_400_000;
    }, 0);
    const months = Math.floor(days / 30.4375);
    if (months < std.minExperienceMonths)
      unmet.push({
        code: 'experience',
        label: 'Kinh nghiệm',
        detail: `${months} tháng, yêu cầu tối thiểu ${std.minExperienceMonths} tháng`,
      });
  }
  const required = (std.requiredCertTypeIds as string[]) ?? [];
  if (required.length) {
    const valid = new Set(
      emp.certificates
        .filter((c) => !c.expiresOn || (fromDate(c.expiresOn) as string) >= day)
        .map((c) => c.typeId),
    );
    const missing = required.filter((t) => !valid.has(t));
    if (missing.length)
      unmet.push({
        code: 'certificate',
        label: 'Chứng chỉ',
        detail: `Thiếu hoặc hết hạn: ${missing.map((t) => certNames.get(t) ?? 'chứng chỉ').join(', ')}`,
      });
  }
  return unmet;
}
