import { BadRequestException, Injectable } from '@nestjs/common';
import type { Scope } from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { getPrisma } from '../prisma/prisma.js';
import { contractWhere, employeeWhere, orgUnitWhere, siteWhere } from '../scope/scope-where.js';
import { buildSheet, day, sheetsToXlsx, vnTime, type ExportSheet } from './data-export.js';

export const EXPORT_KINDS = ['employees', 'sites', 'customers', 'org-units', 'contracts', 'users'] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

/** Quyền cần có cho từng danh mục; dữ liệu xuất luôn lọc theo phạm vi người dùng. */
export const EXPORT_PERMISSION: Record<ExportKind, string> = {
  employees: 'people.read',
  sites: 'sites.read',
  customers: 'sites.read',
  'org-units': 'org.read',
  contracts: 'contracts.read',
  users: 'users.read',
};

export const EXPORT_LABEL: Record<ExportKind, string> = {
  employees: 'Danh sách nhân sự',
  sites: 'Danh sách mục tiêu',
  customers: 'Danh sách khách hàng',
  'org-units': 'Cây tổ chức',
  contracts: 'Danh sách hợp đồng',
  users: 'Danh sách tài khoản',
};

const MAX_ROWS = 50_000;

@Injectable()
export class DataExportService {
  constructor(private readonly audit: AuditService) {}
  private get db() {
    return getPrisma();
  }

  /** Dữ liệu xuất cũng là dữ liệu thấy trên màn hình: không CCCD đầy đủ, không địa chỉ thường trú, không ảnh, không vector. */
  async export(
    kind: ExportKind,
    scope: Scope,
    actorId: string,
    ip?: string,
  ): Promise<{ filename: string; buffer: Buffer; rows: number }> {
    const sheet = await this.sheet(kind, scope);
    await this.audit.append({
      actorUserId: actorId,
      action: 'data.export',
      entity: 'export',
      entityId: kind,
      after: { rows: sheet.rows.length },
      ip,
    });
    const stamp = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    return {
      filename: `${kind}-${stamp}.xlsx`,
      buffer: await sheetsToXlsx([sheet]),
      rows: sheet.rows.length,
    };
  }

  private sheet(kind: ExportKind, scope: Scope): Promise<ExportSheet> {
    switch (kind) {
      case 'employees':
        return this.employees(scope);
      case 'sites':
        return this.sites(scope);
      case 'customers':
        return this.customers(scope);
      case 'org-units':
        return this.orgUnits(scope);
      case 'contracts':
        return this.contracts(scope);
      case 'users':
        return this.users(scope);
      default:
        throw new BadRequestException('Danh mục không hợp lệ');
    }
  }

  private async employees(scope: Scope): Promise<ExportSheet> {
    const rows = await this.db.employee.findMany({
      where: employeeWhere(scope),
      orderBy: [{ orgUnit: { code: 'asc' } }, { code: 'asc' }],
      take: MAX_ROWS,
      include: {
        person: { select: { fullName: true, phone: true, cccdLast4: true, dob: true, gender: true } },
        orgUnit: { select: { code: true, name: true } },
        assignments: {
          where: { toDate: null },
          orderBy: { fromDate: 'desc' },
          take: 1,
          include: { site: { select: { code: true, name: true } } },
        },
      },
    });
    return buildSheet(
      'Nhân sự',
      [
        { header: 'Mã nhân viên', width: 18, value: (e: (typeof rows)[number]) => e.code },
        { header: 'Họ tên', width: 26, value: (e) => e.person.fullName },
        { header: 'CCCD (4 số cuối)', value: (e) => e.person.cccdLast4 },
        { header: 'Ngày sinh', value: (e) => day(e.person.dob) },
        { header: 'Giới tính', value: (e) => e.person.gender },
        { header: 'Điện thoại', value: (e) => e.person.phone },
        { header: 'Chi nhánh (mã)', value: (e) => e.orgUnit.code },
        { header: 'Chi nhánh', width: 26, value: (e) => e.orgUnit.name },
        { header: 'Chức danh', value: (e) => e.title },
        { header: 'Loại', value: (e) => e.kind },
        { header: 'Trạng thái', value: (e) => e.status },
        { header: 'Mục tiêu (mã)', value: (e) => e.assignments[0]?.site.code },
        { header: 'Mục tiêu', width: 28, value: (e) => e.assignments[0]?.site.name },
      ],
      rows,
    );
  }

  private async sites(scope: Scope): Promise<ExportSheet> {
    const rows = await this.db.site.findMany({
      where: siteWhere(scope),
      orderBy: [{ orgUnit: { code: 'asc' } }, { groupName: 'asc' }, { code: 'asc' }],
      take: MAX_ROWS,
      include: {
        customer: { select: { code: true, name: true } },
        orgUnit: { select: { code: true, name: true } },
      },
    });
    // Chi nhánh Sao Vàng, rồi nhóm chi nhánh của khách (không có nhóm xếp cuối), rồi mã theo số (MT2 trước MT10).
    const cmp = (x: string | null, y: string | null) =>
      x === y ? 0 : x === null ? 1 : y === null ? -1 : x.localeCompare(y, 'vi', { numeric: true });
    rows.sort(
      (p, q) =>
        cmp(p.orgUnit.code, q.orgUnit.code) || cmp(p.groupName, q.groupName) || cmp(p.code, q.code),
    );
    return buildSheet(
      'Mục tiêu',
      [
        { header: 'Mã mục tiêu', value: (s: (typeof rows)[number]) => s.code },
        { header: 'Tên mục tiêu', width: 32, value: (s) => s.name },
        { header: 'Khách hàng (mã)', value: (s) => s.customer.code },
        { header: 'Khách hàng', width: 28, value: (s) => s.customer.name },
        { header: 'Chi nhánh (mã)', value: (s) => s.orgUnit.code },
        { header: 'Chi nhánh', width: 26, value: (s) => s.orgUnit.name },
        { header: 'Địa chỉ', width: 36, value: (s) => s.address },
        { header: 'Vĩ độ', value: (s) => (s.lat === null ? null : Number(s.lat)) },
        { header: 'Kinh độ', value: (s) => (s.lng === null ? null : Number(s.lng)) },
        { header: 'Bán kính (m)', value: (s) => s.radiusM },
        { header: 'Chốt lẻ', value: (s) => (s.isSingleGuard ? 'Có' : 'Không') },
        { header: 'Số bảo vệ kế hoạch', value: (s) => s.plannedGuards },
        { header: 'Đang hoạt động', value: (s) => (s.isActive ? 'Có' : 'Không') },
      ],
      rows,
    );
  }

  /** Khách hàng thấy được = khách có mục tiêu hoặc hợp đồng trong phạm vi. */
  private async customers(scope: Scope): Promise<ExportSheet> {
    const rows = await this.db.customer.findMany({
      where: { OR: [{ sites: { some: siteWhere(scope) } }, { contracts: { some: contractWhere(scope) } }] },
      orderBy: { code: 'asc' },
      take: MAX_ROWS,
      include: { _count: { select: { sites: true } } },
    });
    return buildSheet(
      'Khách hàng',
      [
        { header: 'Mã khách hàng', value: (c: (typeof rows)[number]) => c.code },
        { header: 'Mã số thuế', value: (c) => c.taxCode },
        { header: 'Tên khách hàng', width: 36, value: (c) => c.name },
        { header: 'Số mục tiêu', value: (c) => c._count.sites },
      ],
      rows,
    );
  }

  private async orgUnits(scope: Scope): Promise<ExportSheet> {
    const rows = await this.db.orgUnit.findMany({
      where: orgUnitWhere(scope),
      orderBy: [{ kind: 'asc' }, { code: 'asc' }],
      include: { parent: { select: { code: true, name: true } } },
    });
    return buildSheet(
      'Cây tổ chức',
      [
        { header: 'Mã đơn vị', value: (u: (typeof rows)[number]) => u.code },
        { header: 'Tên đơn vị', width: 30, value: (u) => u.name },
        { header: 'Cấp', value: (u) => u.kind },
        { header: 'Thuộc (mã)', value: (u) => u.parent?.code },
        { header: 'Thuộc', width: 26, value: (u) => u.parent?.name },
        { header: 'Đang hoạt động', value: (u) => (u.isActive ? 'Có' : 'Không') },
      ],
      rows,
    );
  }

  private async contracts(scope: Scope): Promise<ExportSheet> {
    const rows = await this.db.contract.findMany({
      where: contractWhere(scope),
      orderBy: [{ endDate: 'asc' }, { number: 'asc' }],
      take: MAX_ROWS,
      include: {
        customer: { select: { code: true, name: true } },
        orgUnit: { select: { code: true, name: true } },
      },
    });
    return buildSheet(
      'Hợp đồng',
      [
        { header: 'Số hợp đồng', width: 22, value: (c: (typeof rows)[number]) => c.number },
        { header: 'Khách hàng', width: 30, value: (c) => c.customer.name },
        { header: 'Chi nhánh phụ trách', width: 26, value: (c) => c.orgUnit.name },
        { header: 'Trạng thái', value: (c) => c.status },
        { header: 'Ngày ký', value: (c) => day(c.signedOn) },
        { header: 'Bắt đầu', value: (c) => day(c.startDate) },
        { header: 'Hết hạn', value: (c) => day(c.endDate) },
        { header: 'VAT (%)', value: (c) => Number(c.vatPercent) },
        { header: 'Ghi chú', width: 30, value: (c) => c.note },
      ],
      rows,
    );
  }

  /** Tài khoản: không bao giờ xuất mật khẩu. Chỉ tài khoản có vai trò nằm trong phạm vi đơn vị của người xuất. */
  private async users(scope: Scope): Promise<ExportSheet> {
    const rows = await this.db.user.findMany({
      where: { roles: { some: { orgUnitId: { in: [...scope.unitIds] } } } },
      orderBy: { username: 'asc' },
      take: MAX_ROWS,
      select: {
        username: true,
        fullName: true,
        phone: true,
        status: true,
        lastLoginAt: true,
        roles: {
          where: { orgUnitId: { in: [...scope.unitIds] } },
          select: { role: { select: { name: true } }, orgUnit: { select: { name: true } } },
        },
      },
    });
    return buildSheet(
      'Tài khoản',
      [
        { header: 'Tên đăng nhập', value: (u: (typeof rows)[number]) => u.username },
        { header: 'Họ tên', width: 26, value: (u) => u.fullName },
        { header: 'Điện thoại', value: (u) => u.phone },
        { header: 'Trạng thái', value: (u) => (u.status === 'active' ? 'Hoạt động' : 'Khóa') },
        {
          header: 'Vai trò (đơn vị)',
          width: 44,
          value: (u) => u.roles.map((r) => `${r.role.name} @ ${r.orgUnit.name}`).join('; '),
        },
        { header: 'Đăng nhập gần nhất', value: (u) => vnTime(u.lastLoginAt) },
      ],
      rows,
    );
  }
}
