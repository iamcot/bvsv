import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@bvsv/db';
import { notifyEvent, officersOfSite } from '@bvsv/core';
import { hasPermission, toCapitalCase } from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { found, fromDate, paged, skipTake, uniq } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import { AuthContextService, type AuthContext } from '../scope/auth-context.service.js';
import { siteWhere } from '../scope/scope-where.js';
import { syncContractRequirements } from '../contracts/contract-requirements.js';

export interface SiteQuery {
  page: number;
  pageSize: number;
  q?: string;
  customerId?: string;
  groupName?: string;
  orgUnitId?: string;
  isActive?: boolean;
  singleGuard?: boolean;
}
export interface SiteInput {
  customerId: string;
  orgUnitId: string;
  /** Bỏ trống khi tạo: tự cấp mã MT<số> kế tiếp. */
  code?: string;
  name: string;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  radiusM?: number;
  isSingleGuard?: boolean;
  plannedPosts?: number | null;
  plannedGuards?: number | null;
  groupName?: string | null;
  customerBranchId?: string | null;
}

const RO = '(SELECT id FROM roster_entries WHERE site_id = ?)';
/** Dữ liệu xóa cùng khi xóa cưỡng bức mục tiêu (theo thứ tự xóa: bảng con trước). `del` có thể nhiều câu. */
const FORCE_TABLES: { label: string; count: string; del: string[]; unassign?: boolean }[] = [
  {
    label: 'Đơn giải trình / nghỉ / đổi ca theo ca của mục tiêu',
    count: `SELECT COUNT(*) n FROM correction_requests WHERE roster_entry_id IN ${RO}`,
    del: [
      `DELETE FROM approval_actions WHERE request_id IN (SELECT id FROM correction_requests WHERE roster_entry_id IN ${RO})`,
      `DELETE FROM correction_requests WHERE roster_entry_id IN ${RO}`,
    ],
  },
  {
    label: 'Cảnh báo',
    count: 'SELECT COUNT(*) n FROM alerts WHERE site_id = ?',
    del: ['DELETE FROM alerts WHERE site_id = ?'],
  },
  {
    label: 'Biên bản giao ca',
    count: 'SELECT COUNT(*) n FROM shift_handovers WHERE site_id = ?',
    del: ['DELETE FROM shift_handovers WHERE site_id = ?'],
  },
  {
    label: 'Lệnh điều động',
    count: 'SELECT COUNT(*) n FROM dispatches WHERE to_site_id = ? OR from_site_id = ?',
    del: [
      `UPDATE dispatches SET roster_entry_id = NULL WHERE roster_entry_id IN ${RO}`,
      'DELETE FROM dispatches WHERE to_site_id = ? OR from_site_id = ?',
    ],
  },
  {
    label: 'Ca thay thế',
    count: 'SELECT COUNT(*) n FROM shift_replacements WHERE site_id = ?',
    del: ['DELETE FROM shift_replacements WHERE site_id = ?'],
  },
  {
    label: 'Công ngày (chưa khóa)',
    count: 'SELECT COUNT(*) n FROM attendance_days WHERE site_id = ?',
    del: ['DELETE FROM attendance_days WHERE site_id = ?'],
  },
  {
    label: 'Lịch ca',
    count: 'SELECT COUNT(*) n FROM roster_entries WHERE site_id = ?',
    del: ['DELETE FROM roster_entries WHERE site_id = ?'],
  },
  {
    label: 'Biên bản nghiệm thu (nháp)',
    count: 'SELECT COUNT(*) n FROM acceptance_reports WHERE site_id = ?',
    del: ['DELETE FROM acceptance_reports WHERE site_id = ?'],
  },
  {
    label: 'Vi phạm kiểm tra',
    count: 'SELECT COUNT(*) n FROM inspection_violations WHERE site_id = ?',
    del: ['DELETE FROM inspection_violations WHERE site_id = ?'],
  },
  {
    label: 'Phiếu kiểm tra mục tiêu',
    count: 'SELECT COUNT(*) n FROM site_inspections WHERE site_id = ?',
    del: ['DELETE FROM site_inspections WHERE site_id = ?'],
  },
  {
    label: 'Khiếu nại',
    count: 'SELECT COUNT(*) n FROM customer_complaints WHERE site_id = ?',
    del: ['DELETE FROM customer_complaints WHERE site_id = ?'],
  },
  {
    label: 'Sự cố',
    count: 'SELECT COUNT(*) n FROM security_incidents WHERE site_id = ?',
    del: ['DELETE FROM security_incidents WHERE site_id = ?'],
  },
  {
    label: 'Khen thưởng',
    count: 'SELECT COUNT(*) n FROM commendations WHERE site_id = ?',
    del: ['DELETE FROM commendations WHERE site_id = ?'],
  },
  {
    label: 'Chi phí mục tiêu',
    count: 'SELECT COUNT(*) n FROM site_costs WHERE site_id = ?',
    del: ['DELETE FROM site_costs WHERE site_id = ?'],
  },
  {
    label: 'Định biên',
    count:
      'SELECT COUNT(*) n FROM post_requirements WHERE post_id IN (SELECT id FROM posts WHERE site_id = ?) OR contract_line_id IN (SELECT id FROM contract_lines WHERE site_id = ?)',
    del: [
      'DELETE FROM post_requirements WHERE post_id IN (SELECT id FROM posts WHERE site_id = ?) OR contract_line_id IN (SELECT id FROM contract_lines WHERE site_id = ?)',
    ],
  },
  {
    label: 'Dòng hợp đồng',
    count: 'SELECT COUNT(*) n FROM contract_lines WHERE site_id = ?',
    del: ['DELETE FROM contract_lines WHERE site_id = ?'],
  },
  {
    label: 'Nhân viên được gỡ khỏi mục tiêu (hồ sơ nhân viên giữ nguyên, về trạng thái chưa gán)',
    unassign: true,
    count: 'SELECT COUNT(*) n FROM assignments WHERE site_id = ?',
    del: ['DELETE FROM assignments WHERE site_id = ?'],
  },
  {
    label: 'Tài khoản cán bộ được gỡ khỏi mục tiêu (tài khoản giữ nguyên, chưa gán đâu)',
    unassign: true,
    count: 'SELECT COUNT(*) n FROM user_sites WHERE site_id = ?',
    del: ['DELETE FROM user_sites WHERE site_id = ?'],
  },
  {
    label: 'Tiêu chuẩn mục tiêu',
    count: 'SELECT COUNT(*) n FROM site_standards WHERE site_id = ?',
    del: ['DELETE FROM site_standards WHERE site_id = ?'],
  },
  {
    label: 'Cấu hình khóa công',
    count: 'SELECT COUNT(*) n FROM lock_rules WHERE site_id = ?',
    del: ['DELETE FROM lock_rules WHERE site_id = ?'],
  },
  {
    label: 'Vị trí gác',
    count: 'SELECT COUNT(*) n FROM posts WHERE site_id = ?',
    del: ['DELETE FROM posts WHERE site_id = ?'],
  },
];
/** Có bản ghi ở đây thì không cho xóa cưỡng bức. */
const FORCE_BLOCKERS: { label: string; count: string; hint: string }[] = [
  {
    label: 'Lượt chấm công',
    count: 'SELECT COUNT(*) n FROM attendance_events WHERE site_id = ?',
    hint: 'lượt chấm là bất biến; hãy ngừng hoạt động mục tiêu',
  },
  {
    label: 'Dữ liệu chấm công của mục tiêu khác đang trỏ vào ca/vị trí của mục tiêu này',
    count: `SELECT (SELECT COUNT(*) FROM attendance_events WHERE site_id <> ? AND (roster_entry_id IN ${RO} OR post_id IN (SELECT id FROM posts WHERE site_id = ?))) + (SELECT COUNT(*) FROM attendance_days WHERE site_id <> ? AND roster_entry_id IN ${RO}) n`,
    hint: 'xóa sẽ làm mất liên kết ở mục tiêu khác',
  },
  {
    label: 'Công ngày đã khóa/chốt kỳ',
    count:
      'SELECT COUNT(*) n FROM attendance_days WHERE site_id = ? AND (locked_at IS NOT NULL OR period_id IS NOT NULL)',
    hint: 'dữ liệu đã chốt chỉ sửa qua đơn giải trình',
  },
  {
    label: 'Biên bản nghiệm thu đã duyệt/gửi',
    count: "SELECT COUNT(*) n FROM acceptance_reports WHERE site_id = ? AND status <> 'draft'",
    hint: 'dữ liệu tài chính đã chốt',
  },
];

@Injectable()
export class SitesService {
  constructor(
    private readonly audit: AuditService,
    private readonly contexts: AuthContextService,
  ) {}
  private get db() {
    return getPrisma();
  }

  // ---- Khách hàng -------------------------------------------------------
  /** Khách hàng thấy được: có ít nhất một mục tiêu trong phạm vi; khách chưa có mục tiêu chỉ hiện với người có quyền ghi mục tiêu. */
  private customerVisible(a: AuthContext) {
    const some = { sites: { some: siteWhere(a.scope) } };
    return hasPermission(a.permissions, 'sites.write') ? { OR: [some, { sites: { none: {} } }] } : some;
  }

  async listCustomers(
    a: AuthContext,
    q: { page: number; pageSize: number; q?: string; missingTax?: boolean; hasContract?: boolean },
  ) {
    const where = {
      AND: [
        this.customerVisible(a),
        q.q
          ? {
              OR: [
                { name: { contains: q.q } },
                { shortName: { contains: q.q } },
                { code: { contains: q.q } },
                { taxCode: { contains: q.q } },
              ],
            }
          : {},
        q.missingTax ? { taxCode: null } : {},
        q.hasContract ? { contracts: { some: {} } } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.db.customer.findMany({ where, orderBy: { name: 'asc' }, ...skipTake(q) }),
      this.db.customer.count({ where }),
    ]);
    const counts = await this.db.site.groupBy({
      by: ['customerId'],
      where: { AND: [siteWhere(a.scope), { customerId: { in: rows.map((r) => r.id) } }] },
      _count: { _all: true },
    });
    const n = new Map(counts.map((c) => [c.customerId, c._count._all]));
    const cc = await this.db.contract.groupBy({
      by: ['customerId'],
      where: { customerId: { in: rows.map((r) => r.id) } },
      _count: { _all: true },
    });
    const contracts = new Map(cc.map((c) => [c.customerId, c._count._all]));
    return paged(
      rows.map((r) => ({ ...r, siteCount: n.get(r.id) ?? 0, contractCount: contracts.get(r.id) ?? 0 })),
      total,
      q,
    );
  }

  /**
   * Tra tên/địa chỉ doanh nghiệp theo MST qua API công khai (VietQR, không cần khóa); nếu cấu hình
   * CASSO_APP_ID/CASSO_APP_SECRET thì dùng API IDKit của Casso. Tên viết hoa toàn bộ được đổi sang Capital Case.
   * Chiều ngược lại (tên → MST) không có API công khai miễn phí nên giao diện chỉ mở trang tra cứu bên ngoài.
   */
  async lookupTaxCode(taxCode: string) {
    const fail = (msg: string): never => {
      throw new BadRequestException(msg);
    };
    let name: string | undefined;
    let address: string | undefined;
    const appId = process.env.CASSO_APP_ID;
    const secret = process.env.CASSO_APP_SECRET;
    try {
      if (appId && secret) {
        const tk = await fetch('https://openapi.casso.vn/oauth/token', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ app_id: appId, app_secret: secret }),
          signal: AbortSignal.timeout(8000),
        });
        const token = ((await tk.json()) as { access_token?: string }).access_token;
        if (!token) fail('Không lấy được token tra cứu MST');
        const r = await fetch(`https://openapi.casso.vn/idkit/v1/business/${taxCode}`, {
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(8000),
        });
        const j = (await r.json()) as { business?: { name?: string; address?: string } };
        name = j.business?.name;
        address = j.business?.address;
      } else {
        const r = await fetch(`https://api.vietqr.io/v2/business/${taxCode}`, {
          signal: AbortSignal.timeout(8000),
        });
        const j = (await r.json()) as { code?: string; data?: { name?: string; address?: string } | null };
        if (j.code === '00') {
          name = j.data?.name;
          address = j.data?.address;
        }
      }
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
      fail('Không kết nối được dịch vụ tra cứu MST, nhập tay hoặc thử lại sau');
    }
    if (!name) fail('Không tìm thấy doanh nghiệp có MST này');
    return { taxCode, name: toCapitalCase(name as string), address: address ? toCapitalCase(address) : null };
  }

  async createCustomer(
    a: AuthContext,
    input: {
      code?: string;
      taxCode?: string | null;
      name: string;
      shortName?: string | null;
      contact?: unknown;
    },
    ip?: string,
  ) {
    // Có MST thì mã khách hàng = MST.
    const code = input.taxCode ?? input.code;
    if (!code) throw new BadRequestException('Nhập MST hoặc mã khách hàng');
    const row = await uniq(
      this.db.customer.create({
        data: {
          code,
          taxCode: input.taxCode ?? null,
          name: input.name,
          shortName: input.shortName || null,
          contact: (input.contact ?? undefined) as never,
        },
      }),
      'Mã hoặc MST khách hàng đã tồn tại',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer.create',
      entity: 'customer',
      entityId: row.id,
      after: input,
      ip,
    });
    return row;
  }

  /**
   * Khách hàng dùng chung nhiều chi nhánh: ai thấy được và có quyền ghi mục tiêu đều sửa được mã/tên/liên hệ.
   * Mọi liên kết dùng id nên đổi mã không làm gãy dữ liệu; nhập Excel lần sau tìm lại theo tên nếu mã đã đổi.
   */
  async updateCustomer(
    a: AuthContext,
    id: string,
    input: {
      code?: string;
      taxCode?: string | null;
      name?: string;
      shortName?: string | null;
      contact?: unknown;
    },
    ip?: string,
  ) {
    const before = found(
      await this.db.customer.findFirst({ where: { AND: [{ id }, this.customerVisible(a)] } }),
    );
    const row = await uniq(
      this.db.customer.update({
        where: { id },
        data: {
          // Có MST thì mã = MST; xóa MST thì giữ mã hiện tại (hoặc mã người dùng nhập).
          code: input.taxCode ?? input.code,
          taxCode: input.taxCode,
          name: input.name,
          shortName: input.shortName === undefined ? undefined : input.shortName || null,
          contact: input.contact as never,
        },
      }),
      'Mã hoặc MST khách hàng đã tồn tại',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer.update',
      entity: 'customer',
      entityId: id,
      before: { code: before.code, taxCode: before.taxCode, name: before.name, contact: before.contact },
      after: input,
      ip,
    });
    return row;
  }

  /** Nhóm (chi nhánh của khách, vd. chi nhánh ngân hàng) trong phạm vi, đếm mục tiêu. */
  async customerGroups(a: AuthContext, customerId: string) {
    found(
      await this.db.customer.findFirst({ where: { AND: [{ id: customerId }, this.customerVisible(a)] } }),
    );
    const rows = await this.db.site.groupBy({
      by: ['groupName'],
      where: { AND: [siteWhere(a.scope), { customerId }] },
      _count: { _all: true },
    });
    return rows.map((r) => ({ groupName: r.groupName, siteCount: r._count._all }));
  }

  // ---- Mục tiêu ---------------------------------------------------------
  async listSites(a: AuthContext, q: SiteQuery) {
    const where = {
      AND: [
        siteWhere(a.scope),
        q.customerId ? { customerId: q.customerId } : {},
        q.groupName ? { groupName: q.groupName } : {},
        q.orgUnitId ? { orgUnitId: q.orgUnitId } : {},
        q.isActive === undefined ? {} : { isActive: q.isActive },
        q.singleGuard === undefined ? {} : { isSingleGuard: q.singleGuard },
        q.q
          ? {
              OR: [
                { name: { contains: q.q } },
                { code: { contains: q.q } },
                { address: { contains: q.q } },
                { customer: { OR: [{ name: { contains: q.q } }, { shortName: { contains: q.q } }] } },
              ],
            }
          : {},
      ],
    };
    const [items, total] = await Promise.all([
      this.db.site.findMany({
        omit: { qrToken: true },
        where,
        orderBy: { name: 'asc' },
        include: {
          customer: { select: { id: true, code: true, name: true, shortName: true } },
          orgUnit: { select: { id: true, code: true, name: true } },
          _count: { select: { posts: true } },
        },
        ...skipTake(q),
      }),
      this.db.site.count({ where }),
    ]);
    // Tóm tắt định biên đang hiệu lực (số dòng) để trang Định biên hiện sẵn danh sách mục tiêu.
    const reqRows = items.length
      ? await this.db.postRequirement.findMany({
          where: {
            post: { siteId: { in: items.map((i) => i.id) } },
            OR: [{ toDate: null }, { toDate: { gte: new Date(new Date().toISOString().slice(0, 10)) } }],
          },
          select: { post: { select: { siteId: true } } },
        })
      : [];
    const reqCount = new Map<string, number>();
    for (const r of reqRows) reqCount.set(r.post.siteId, (reqCount.get(r.post.siteId) ?? 0) + 1);
    return paged(
      items.map(({ _count, ...i }) => ({
        ...i,
        postCount: _count.posts,
        requirementCount: reqCount.get(i.id) ?? 0,
      })),
      total,
      q,
    );
  }

  async getSite(a: AuthContext, id: string) {
    return found(
      await this.db.site.findFirst({
        omit: { qrToken: true },
        where: { AND: [{ id }, siteWhere(a.scope)] },
        include: {
          customer: { select: { id: true, code: true, name: true } },
          orgUnit: { select: { id: true, code: true, name: true } },
          posts: { orderBy: { sort: 'asc' } },
        },
      }),
    );
  }

  private async assertCustomer(customerId: string) {
    if (!(await this.db.customer.findUnique({ where: { id: customerId }, select: { id: true } }))) {
      throw new BadRequestException('Khách hàng không tồn tại');
    }
  }

  /** Chi nhánh khách phải thuộc đúng khách hàng của mục tiêu. */
  private async assertBranch(branchId: string | null | undefined, customerId: string) {
    if (!branchId) return;
    const b = await this.db.customerBranch.findUnique({ where: { id: branchId } });
    if (!b || b.customerId !== customerId)
      throw new BadRequestException('Chi nhánh khách hàng không thuộc khách hàng của mục tiêu');
  }

  /** Số vị trí / số bảo vệ kế hoạch là định biên: chỉ người có quyền `staffing.write` (mặc định chỉ quản trị) được đặt. */
  private assertStaffing(
    a: AuthContext,
    input: { plannedPosts?: unknown; plannedGuards?: unknown },
    before?: {
      plannedPosts: number | null;
      plannedGuards: number | null;
    },
  ) {
    if (hasPermission(a.permissions, 'staffing.write')) return;
    const changed = (k: 'plannedPosts' | 'plannedGuards') =>
      input[k] !== undefined && input[k] !== (before ? before[k] : null);
    if (changed('plannedPosts') || changed('plannedGuards'))
      throw new ForbiddenException(
        'Chỉ quản trị hệ thống được sửa định biên (số vị trí, số bảo vệ kế hoạch)',
      );
  }

  /** Mã mục tiêu kế tiếp: MT<số lớn nhất hiện có + 1>. */
  private async nextSiteCode(): Promise<string> {
    const [r] = await this.db.$queryRaw<{ n: bigint | number | null }[]>`
      SELECT MAX(CAST(SUBSTRING(code, 3) AS UNSIGNED)) AS n FROM sites WHERE code REGEXP '^MT[0-9]+$'`;
    return `MT${Number(r?.n ?? 0) + 1}`;
  }

  async createSite(a: AuthContext, input: SiteInput, ip?: string) {
    this.assertStaffing(a, input);
    if (!a.scope.unitIds.has(input.orgUnitId))
      throw new ForbiddenException('Chi nhánh ngoài phạm vi quản lý');
    await this.assertCustomer(input.customerId);
    await this.assertBranch(input.customerBranchId, input.customerId);
    const create = (code: string) =>
      this.db.site.create({
        data: { ...input, code, qrToken: randomBytes(32).toString('hex') },
        omit: { qrToken: true },
      });
    let row;
    if (input.code) row = await uniq(create(input.code), 'Mã mục tiêu đã tồn tại');
    else {
      // Tự cấp MT<số> tiếp theo; hai người tạo cùng lúc có thể trùng mã nên thử lại.
      for (let i = 0; ; i++) {
        try {
          row = await create(await this.nextSiteCode());
          break;
        } catch (e) {
          if ((e as { code?: string }).code !== 'P2002' || i >= 4) throw e;
        }
      }
    }
    await this.contexts.invalidateAll();
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'site.create',
      entity: 'site',
      entityId: row.id,
      after: { ...input, code: row.code },
      ip,
    });
    return row;
  }

  async updateSite(
    a: AuthContext,
    id: string,
    input: Partial<SiteInput> & { isActive?: boolean },
    ip?: string,
  ) {
    const before = found(await this.db.site.findFirst({ where: { AND: [{ id }, siteWhere(a.scope)] } }));
    this.assertStaffing(a, input, before);
    if (input.orgUnitId && input.orgUnitId !== before.orgUnitId && !a.scope.unitIds.has(input.orgUnitId)) {
      throw new ForbiddenException('Chi nhánh mới ngoài phạm vi quản lý');
    }
    const data: typeof input & { groupName?: string | null } = { ...input };
    const moved = input.customerId !== undefined && input.customerId !== before.customerId;
    if (moved) {
      // Chuyển khách hàng là thao tác nhạy cảm (đổi quan hệ hợp đồng): chỉ quản trị hệ thống.
      if (!a.permissions.includes('*'))
        throw new ForbiddenException('Chỉ quản trị hệ thống được chuyển mục tiêu sang khách hàng khác');
      found(
        await this.db.customer.findUnique({ where: { id: input.customerId } }),
        'Không tìm thấy khách hàng đích',
      );
      data.groupName = null; // nhóm thuộc khách hàng cũ
      if (input.customerBranchId === undefined) data.customerBranchId = null; // chi nhánh khách cũ không còn đúng
    } else delete data.customerId;
    if (input.customerBranchId !== undefined)
      await this.assertBranch(input.customerBranchId, input.customerId ?? before.customerId);
    const row = await uniq(
      this.db.site.update({ where: { id }, data, omit: { qrToken: true } }),
      'Mã mục tiêu đã tồn tại',
    );
    if (input.orgUnitId && input.orgUnitId !== before.orgUnitId) await this.contexts.invalidateAll();
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'site.update',
      entity: 'site',
      entityId: id,
      before: Object.fromEntries(Object.keys(data).map((k) => [k, (before as Record<string, unknown>)[k]])),
      after: data,
      ip,
    });
    return row;
  }

  /**
   * Xóa mục tiêu chỉ khi không còn dữ liệu con (giữ nhật ký chấm công/điều động/cảnh báo nguyên vẹn).
   * Vị trí gác trống (chưa có lịch, lượt chấm, cảnh báo, định biên) xóa kèm; cấu hình khóa công của mục tiêu xóa kèm.
   */
  async deleteSite(a: AuthContext, id: string, ip?: string) {
    const site = found(await this.db.site.findFirst({ where: { AND: [{ id }, siteWhere(a.scope)] } }));
    const w = { siteId: id };
    const counts = await Promise.all([
      this.db.rosterEntry.count({ where: w }),
      this.db.attendanceEvent.count({ where: w }),
      this.db.attendanceDay.count({ where: w }),
      this.db.dispatch.count({ where: { OR: [{ toSiteId: id }, { fromSiteId: id }] } }),
      this.db.alert.count({ where: w }),
      this.db.userSite.count({ where: w }),
      this.db.assignment.count({ where: w }),
      this.db.postRequirement.count({ where: { post: w } }),
      this.db.contractLine.count({ where: w }),
      this.db.acceptanceReport.count({ where: w }),
      this.db.shiftHandover.count({ where: w }),
      this.db.siteInspection.count({ where: w }),
      this.db.customerComplaint.count({ where: w }),
      this.db.securityIncident.count({ where: w }),
      this.db.commendation.count({ where: w }),
      this.db.siteCost.count({ where: w }),
    ]);
    const labels = [
      'lịch ca',
      'lượt chấm công',
      'công ngày',
      'lệnh điều động',
      'cảnh báo',
      'cán bộ được giao',
      'nhân viên biên chế',
      'định biên',
      'dòng hợp đồng',
      'biên bản nghiệm thu',
      'biên bản giao ca',
      'kiểm tra mục tiêu',
      'khiếu nại',
      'sự cố',
      'khen thưởng',
      'chi phí',
    ];
    const used = labels.flatMap((l, i) => (counts[i] ? [`${l} (${counts[i]})`] : []));
    if (used.length)
      throw new ConflictException({
        code: 'has_children',
        message: `Không xóa được mục tiêu vì còn dữ liệu liên kết: ${used.join(', ')}. Có thể ngừng hoạt động thay vì xóa.`,
      });
    await this.db.$transaction(async (tx) => {
      await tx.post.deleteMany({ where: w });
      await tx.lockRule.deleteMany({ where: w });
      await tx.site.delete({ where: { id } });
    });
    await this.contexts.invalidateAll();
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'site.delete',
      entity: 'site',
      entityId: id,
      before: { code: site.code, name: site.name, customerId: site.customerId, orgUnitId: site.orgUnitId },
      ip,
    });
  }

  /**
   * Xóa cưỡng bức: xem trước những gì sẽ bị xóa và những gì chặn xóa. Chỉ admin (quyền `*`).
   * Chặn khi đã có lượt chấm công (bất biến), công đã khóa/chốt kỳ, hoặc biên bản nghiệm thu đã duyệt.
   */
  async forceDeletePreview(a: AuthContext, id: string) {
    this.requireAdmin(a);
    found(
      await this.db.site.findFirst({ where: { AND: [{ id }, siteWhere(a.scope)] }, select: { id: true } }),
    );
    const p = await this.siteDeleteInfo(id);
    return { ...p, canForce: p.blockers.length === 0 && p.contracts.length === 0 };
  }

  /** Số liệu xóa một mục tiêu (không kiểm tra quyền: người gọi phải đã kiểm tra). Hợp đồng còn dòng ở mục tiêu cũng chặn. */
  async siteDeleteInfo(id: string) {
    const site = found(await this.db.site.findUnique({ where: { id } }));
    const items: { label: string; rows: number; unassign?: boolean }[] = [];
    for (const t of FORCE_TABLES) {
      const rows = await this.countRaw(t.count, id);
      if (rows) items.push({ label: t.label, rows, ...(t.unassign ? { unassign: true } : {}) });
    }
    const blockers: string[] = [];
    for (const b of FORCE_BLOCKERS) {
      const n = await this.countRaw(b.count, id);
      if (n) blockers.push(`${b.label} (${n}): ${b.hint}`);
    }
    const contracts = await this.db.contract.findMany({
      where: { lines: { some: { siteId: id } } },
      select: { id: true, number: true, status: true, customer: { select: { name: true } } },
      orderBy: { number: 'asc' },
      take: 100,
    });
    return {
      id,
      code: site.code,
      name: site.name,
      items,
      blockers,
      contracts: contracts.map((c) => ({
        id: c.id,
        number: c.number,
        status: c.status,
        customerName: c.customer.name,
      })),
    };
  }

  /** Xóa dữ liệu của một mục tiêu trong transaction của người gọi. */
  async deleteSiteDataTx(tx: Pick<PrismaClient, '$executeRawUnsafe'>, id: string) {
    for (const t of FORCE_TABLES)
      for (const sql of t.del) await tx.$executeRawUnsafe(sql, ...Array(sql.split('?').length - 1).fill(id));
    await tx.$executeRawUnsafe('DELETE FROM sites WHERE id = ?', id);
  }

  async forceDeleteSite(a: AuthContext, id: string, confirmCode: string, ip?: string) {
    const prev = await this.forceDeletePreview(a, id);
    if (prev.contracts.length)
      throw new ConflictException({
        code: 'has_contracts',
        message: `Mục tiêu còn liên kết ${prev.contracts.length} hợp đồng (${prev.contracts
          .slice(0, 5)
          .map((c) => c.number)
          .join(', ')}). Gỡ mục tiêu khỏi hợp đồng trước.`,
      });
    if (prev.blockers.length)
      throw new ConflictException({
        code: 'force_blocked',
        message: `Không xóa cưỡng bức được: ${prev.blockers.join('; ')}.`,
      });
    if (confirmCode.trim().toUpperCase() !== prev.code.toUpperCase())
      throw new ConflictException({
        code: 'confirm_mismatch',
        message: `Gõ đúng mã mục tiêu (${prev.code}) để xác nhận.`,
      });
    await this.db.$transaction(async (tx) => this.deleteSiteDataTx(tx, id), { timeout: 60_000 });
    await this.contexts.invalidateAll();
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'site.force_delete',
      entity: 'site',
      entityId: id,
      before: { code: prev.code, name: prev.name, deleted: prev.items },
      ip,
    });
    return { ok: true, deleted: prev.items };
  }

  private requireAdmin(a: AuthContext) {
    if (!a.permissions.includes('*')) throw new ForbiddenException('Chỉ quản trị viên được xóa cưỡng bức');
  }

  private async countRaw(sql: string, id: string): Promise<number> {
    const rows = await this.db.$queryRawUnsafe<{ n: bigint | number }[]>(
      sql,
      ...Array(sql.split('?').length - 1).fill(id),
    );
    return Number(rows[0]?.n ?? 0);
  }

  /** Xóa khách hàng chưa có mục tiêu nào (kể cả mục tiêu ngoài phạm vi người xóa). */
  async deleteCustomer(a: AuthContext, id: string, ip?: string) {
    const c = found(await this.db.customer.findFirst({ where: { AND: [{ id }, this.customerVisible(a)] } }));
    const n = await this.db.site.count({ where: { customerId: id } });
    if (n > 0)
      throw new ConflictException({
        code: 'has_children',
        message: `Không xóa được khách hàng vì còn ${n} mục tiêu. Chuyển hoặc xóa các mục tiêu trước.`,
      });
    const [contracts, branches] = await Promise.all([
      this.db.contract.count({ where: { customerId: id } }),
      this.db.customerBranch.count({ where: { customerId: id } }),
    ]);
    if (contracts > 0 || branches > 0)
      throw new ConflictException({
        code: 'has_children',
        message: `Không xóa được khách hàng vì còn ${contracts} hợp đồng và ${branches} chi nhánh khách hàng.`,
      });
    await this.db.customer.delete({ where: { id } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer.delete',
      entity: 'customer',
      entityId: id,
      before: { code: c.code, name: c.name },
      ip,
    });
  }

  /** Mã QR dán tại mục tiêu. Mỗi lần xem ghi nhật ký truy cập (mã là bằng chứng có mặt tại chỗ). */
  async getQr(a: AuthContext, id: string) {
    const site = found(
      await this.db.site.findFirst({
        where: { AND: [{ id }, siteWhere(a.scope)] },
        select: { id: true, code: true, name: true, qrToken: true },
      }),
    );
    await this.audit.logAccess(a.user.id, 'site', id, 'qr_token');
    return { token: site.qrToken, siteCode: site.code, siteName: site.name };
  }

  /** Đổi mã QR (khi lộ hoặc mất tờ dán): mã cũ vô hiệu ngay. */
  async rotateQr(a: AuthContext, id: string, ip?: string) {
    const site = found(
      await this.db.site.findFirst({
        where: { AND: [{ id }, siteWhere(a.scope)] },
        select: { id: true, code: true, name: true },
      }),
    );
    const token = randomBytes(32).toString('hex');
    await this.db.site.update({ where: { id }, data: { qrToken: token } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'site.qr_rotate',
      entity: 'site',
      entityId: id,
      ip,
    });
    await notifyEvent(this.db, [officersOfSite(this.db, id, new Date())], a.user.id, {
      event: 'qr_rotated',
      siteId: id,
      refId: id,
      message: 'Cần in và dán lại mã QR mới.',
      actorName: a.user.fullName,
    });
    return { token, siteCode: site.code, siteName: site.name };
  }

  // ---- Vị trí gác -------------------------------------------------------
  async listPosts(a: AuthContext, siteId: string) {
    found(
      await this.db.site.findFirst({
        where: { AND: [{ id: siteId }, siteWhere(a.scope)] },
        select: { id: true },
      }),
    );
    // Vị trí của dòng hợp đồng đang hiệu lực tự hiện ở mục tiêu, không cần bấm đồng bộ (idempotent).
    const pending = await this.db.contractLine.findMany({
      where: { siteId, closedFrom: null, contract: { status: 'active' } },
      select: { contractId: true },
      distinct: ['contractId'],
    });
    for (const p of pending) await syncContractRequirements(this.db, p.contractId);
    const posts = await this.db.post.findMany({ where: { siteId }, orderBy: { sort: 'asc' } });
    // Số lượng trên hợp đồng đang hiệu lực: chỉ để gợi ý số người khi thêm định biên, KHÔNG phải số người.
    const lines = await this.db.contractLine.findMany({
      where: { postId: { in: posts.map((p) => p.id) }, closedFrom: null, contract: { status: 'active' } },
      include: {
        serviceType: { select: { hoursPerDay: true, schedule: true } },
        contract: { select: { endDate: true } },
      },
    });
    const byPost = new Map<
      string,
      { qty: number; hours: number; schedule: string; from: string; to: string }
    >();
    for (const l of lines) {
      const cur = byPost.get(l.postId!) ?? {
        qty: 0,
        hours: l.serviceType.hoursPerDay,
        schedule: l.serviceType.schedule,
        from: fromDate(l.fromDate)!,
        to: fromDate(l.toDate ?? l.contract.endDate)!,
      };
      cur.qty += l.quantity;
      cur.from = fromDate(l.fromDate)! < cur.from ? fromDate(l.fromDate)! : cur.from;
      const lineTo = fromDate(l.toDate ?? l.contract.endDate)!;
      if (lineTo > cur.to) cur.to = lineTo;
      byPost.set(l.postId!, cur);
    }
    return posts.map((p) => ({
      ...p,
      contractQuantity: byPost.get(p.id)?.qty ?? 0,
      contractHours: byPost.get(p.id)?.hours ?? null,
      contractSchedule: byPost.get(p.id)?.schedule ?? null,
      contractFrom: byPost.get(p.id)?.from ?? null,
      contractTo: byPost.get(p.id)?.to ?? null,
    }));
  }

  async createPost(a: AuthContext, siteId: string, input: { name: string; sort?: number }, ip?: string) {
    found(
      await this.db.site.findFirst({
        where: { AND: [{ id: siteId }, siteWhere(a.scope)] },
        select: { id: true },
      }),
    );
    const row = await this.db.post.create({ data: { siteId, name: input.name, sort: input.sort ?? 0 } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'post.create',
      entity: 'post',
      entityId: row.id,
      after: { siteId, ...input },
      ip,
    });
    return row;
  }

  async updatePost(a: AuthContext, id: string, input: { name?: string; sort?: number }, ip?: string) {
    const post = found(await this.db.post.findFirst({ where: { id, site: siteWhere(a.scope) } }));
    const row = await this.db.post.update({ where: { id }, data: input });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'post.update',
      entity: 'post',
      entityId: id,
      before: { name: post.name, sort: post.sort },
      after: input,
      ip,
    });
    return row;
  }

  /**
   * Xóa vị trí gác nhập nhầm hoặc nhập thử. Chặn khi còn lịch ca, chấm công, bàn giao ca hay định biên sinh từ
   * hợp đồng gắn vào vị trí; định biên nhập tay và cảnh báo thiếu người (sinh lại được) xóa cùng vị trí.
   */
  async deletePost(a: AuthContext, id: string, ip?: string) {
    const post = found(await this.db.post.findFirst({ where: { id, site: siteWhere(a.scope) } }));
    const counts = await Promise.all([
      this.db.rosterEntry.count({ where: { postId: id } }),
      this.db.attendanceEvent.count({ where: { postId: id } }),
      this.db.shiftHandover.count({ where: { postId: id } }),
      this.db.postRequirement.count({ where: { postId: id, contractLineId: { not: null } } }),
    ]);
    const labels = ['lịch ca', 'lượt chấm công', 'bàn giao ca', 'định biên sinh từ hợp đồng'];
    const used = labels.flatMap((l, i) => (counts[i] ? [`${l} (${counts[i]})`] : []));
    if (used.length)
      throw new ConflictException({
        code: 'has_children',
        message: `Không xóa được vị trí vì còn dữ liệu liên kết: ${used.join(', ')}.`,
      });
    await this.db.$transaction(async (tx) => {
      await tx.alert.deleteMany({ where: { postId: id } });
      // Dòng hợp đồng không còn trỏ vào vị trí đã xóa; mở lại danh sách vị trí sẽ tự tạo lại theo tên trên hợp đồng.
      await tx.contractLine.updateMany({ where: { postId: id }, data: { postId: null } });
      await tx.postRequirement.deleteMany({ where: { postId: id } });
      await tx.post.delete({ where: { id } });
    });
    await this.contexts.invalidateAll();
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'post.delete',
      entity: 'post',
      entityId: id,
      before: { siteId: post.siteId, name: post.name, sort: post.sort },
      ip,
    });
  }
}
