import { BadRequestException, Injectable } from '@nestjs/common';
import { hasPermission, workDateOf } from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, toDate } from '../common/http.js';
import { StandardsService } from '../dispatch/standards.service.js';
import { maskCode } from '../employees/employees.service.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere, siteWhere } from '../scope/scope-where.js';

const dayMs = 86_400_000;

/**
 * Huấn luyện PCCC và CNCH (D10): góc nhìn chuyên biệt trên dữ liệu D5. "PCCC/CNCH" là mọi loại chứng chỉ
 * thuộc nhóm `fire`, nên loại mới thêm sau vẫn được tính mà không cần sửa mã.
 */
@Injectable()
export class SafetyTrainingService {
  constructor(
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly standards: StandardsService,
  ) {}
  private get db() {
    return getPrisma();
  }
  private today() {
    return workDateOf(this.clock.now());
  }

  /** Độ phủ chứng chỉ PCCC/CNCH còn hạn của người đang làm tại từng mục tiêu so với số tối thiểu. */
  async coverage(a: AuthContext, q: { customerId?: string; unitId?: string; onlyShort?: boolean }) {
    const today = this.today();
    const sites = await this.db.site.findMany({
      where: {
        AND: [
          siteWhere(a.scope),
          { isActive: true, isTest: false },
          q.customerId ? { customerId: q.customerId } : {},
          q.unitId ? { orgUnitId: q.unitId } : {},
        ],
      },
      orderBy: [{ customer: { name: 'asc' } }, { name: 'asc' }],
      include: {
        customer: { select: { id: true, name: true } },
        orgUnit: { select: { id: true, name: true } },
      },
    });
    const staff = await this.standards.staffBySite(
      sites.map((s) => s.id),
      today,
    );
    const empIds = [...new Set([...staff.values()].flatMap((v) => [...v]))];
    const certs = await this.db.employeeCertificate.findMany({
      where: {
        employeeId: { in: empIds },
        type: { category: 'fire' },
        OR: [{ expiresOn: null }, { expiresOn: { gte: toDate(today) } }],
      },
      select: { employeeId: true },
    });
    const certified = new Set(certs.map((c) => c.employeeId));
    const items = sites.map((s) => {
      const ids = [...(staff.get(s.id) ?? [])];
      const have = ids.filter((i) => certified.has(i)).length;
      const min = s.minSafetyCertified;
      return {
        siteId: s.id,
        siteCode: s.code,
        siteName: s.name,
        customerId: s.customer.id,
        customerName: s.customer.name,
        unitId: s.orgUnit.id,
        unitName: s.orgUnit.name,
        guards: ids.length,
        certified: have,
        minimum: min,
        missing: Math.max(0, min - have),
        status: min === 0 ? ('none' as const) : have >= min ? ('ok' as const) : ('short' as const),
      };
    });
    const shown = q.onlyShort ? items.filter((i) => i.status === 'short') : items;
    return { today, shortSites: items.filter((i) => i.status === 'short').length, items: shown };
  }

  /** Đặt số tối thiểu người có chứng chỉ PCCC/CNCH tại mục tiêu. */
  async setMinimum(a: AuthContext, siteId: string, minimum: number, ip?: string) {
    const site = found(
      await this.db.site.findFirst({
        where: { AND: [{ id: siteId }, siteWhere(a.scope)] },
        select: { id: true, minSafetyCertified: true },
      }),
    );
    if (!Number.isInteger(minimum) || minimum < 0 || minimum > 999)
      throw new BadRequestException('Số tối thiểu không hợp lệ');
    await this.db.site.update({ where: { id: siteId }, data: { minSafetyCertified: minimum } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'site.safety_minimum.update',
      entity: 'site',
      entityId: siteId,
      before: { minimum: site.minSafetyCertified },
      after: { minimum },
      ip,
    });
    return { siteId, minimum };
  }

  /**
   * Chứng chỉ PCCC/CNCH hết hạn trong `withinDays` ngày tới (kể cả đã quá hạn) của nhân viên đang làm việc.
   * Bỏ qua chứng chỉ đã được thay bằng chứng chỉ cùng loại có hạn muộn hơn. Kèm khóa huấn luyện sắp tới để ghi danh nhanh.
   */
  async due(a: AuthContext, withinDays: number) {
    const today = this.today();
    const horizon = new Date(toDate(today).getTime() + withinDays * dayMs);
    const rows = await this.db.employeeCertificate.findMany({
      where: {
        type: { category: 'fire' },
        expiresOn: { not: null, lte: horizon },
        employee: { AND: [employeeWhere(a.scope), { status: 'active' }] },
      },
      include: {
        type: { select: { id: true, name: true } },
        employee: {
          select: {
            id: true,
            code: true,
            orgUnit: { select: { name: true } },
            person: { select: { fullName: true } },
          },
        },
      },
      orderBy: [{ expiresOn: 'asc' }],
      take: 1000,
    });
    const later = await this.db.employeeCertificate.findMany({
      where: {
        employeeId: { in: [...new Set(rows.map((r) => r.employeeId))] },
        typeId: { in: [...new Set(rows.map((r) => r.typeId))] },
        OR: [{ expiresOn: null }, { expiresOn: { gt: horizon } }],
      },
      select: { employeeId: true, typeId: true },
    });
    const renewed = new Set(later.map((l) => `${l.employeeId}:${l.typeId}`));
    const seen = new Set<string>();
    const items = rows
      .filter((r) => {
        const k = `${r.employeeId}:${r.typeId}`;
        if (renewed.has(k) || seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .map((r) => {
        const expiresOn = fromDate(r.expiresOn) as string;
        return {
          certificateId: r.id,
          employeeId: r.employeeId,
          employeeCode: hasPermission(a.permissions, 'people.sensitive.read')
            ? r.employee.code
            : maskCode(r.employee.code),
          employeeName: r.employee.person.fullName,
          orgUnitName: r.employee.orgUnit.name,
          typeId: r.typeId,
          typeName: r.type.name,
          expiresOn,
          daysLeft: Math.round((r.expiresOn!.getTime() - toDate(today).getTime()) / dayMs),
        };
      });
    const next = await this.db.trainingCourse.findFirst({
      where: { status: 'planned', startsOn: { gte: toDate(today) }, type: { category: 'fire' } },
      orderBy: { startsOn: 'asc' },
      select: { id: true, title: true, startsOn: true, typeId: true },
    });
    return {
      today,
      nextCourse: next ? { ...next, startsOn: fromDate(next.startsOn) as string } : null,
      items,
    };
  }
}
