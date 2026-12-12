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

  private view(siteId: string, s: Awaited<ReturnType<StandardsService['raw']>>) {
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
      await this.db.employee.findUnique({
        where: { id: employeeId },
        include: {
          person: { select: { dob: true, heightCm: true } },
          periods: { select: { startDate: true, endDate: true } },
          certificates: { select: { typeId: true, expiresOn: true } },
        },
      }),
      'Không tìm thấy nhân viên',
    );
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
      if (missing.length) {
        const types = await this.db.certificateType.findMany({
          where: { id: { in: missing } },
          select: { name: true },
        });
        unmet.push({
          code: 'certificate',
          label: 'Chứng chỉ',
          detail: `Thiếu hoặc hết hạn: ${types.map((t) => t.name).join(', ')}`,
        });
      }
    }
    return { ok: unmet.length === 0, unmet, enforcement: std.enforcement };
  }
}
