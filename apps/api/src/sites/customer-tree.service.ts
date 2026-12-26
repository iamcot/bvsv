import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { hasPermission, requiredGuards, todayVn } from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { found, uniq } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { siteWhere } from '../scope/scope-where.js';

export interface TreeSite {
  id: string;
  code: string;
  name: string;
  address: string | null;
  isActive: boolean;
  radiusM: number;
  isSingleGuard: boolean;
  plannedPosts: number | null;
  plannedGuards: number | null;
  /** Chi nhánh Sao Vàng phụ trách (tên đầy đủ). */
  unit: string;
  unitId: string;
  /** Mã ngắn (hoặc mã) của đơn vị phụ trách. */
  unitCode: string;
  /** Không còn dữ liệu liên kết nào: xóa được. */
  canDelete: boolean;
}
export interface TreeBranch {
  id: string;
  code: string;
  name: string;
  kind: 'head_office' | 'branch';
  contracts: number;
  canDelete: boolean;
  sites: TreeSite[];
}
export interface TreeCustomer {
  id: string;
  code: string;
  name: string;
  shortName: string | null;
  taxCode: string | null;
  contracts: number;
  canDelete: boolean;
  /** Mục tiêu của khách chưa gán chi nhánh. */
  looseSites: TreeSite[];
  branches: TreeBranch[];
}
export interface TreeGroup {
  /** null = khách lẻ chưa vào nhóm nào. */
  id: string | null;
  name: string | null;
  shortCode?: string | null;
  customers: TreeCustomer[];
}

/** Cây xếp theo mã, so phần số theo giá trị (KH4 đứng trước KH22). */
const byCode = (x: { code: string }, y: { code: string }) =>
  x.code.localeCompare(y.code, 'vi', { numeric: true });

export type MoveKind = 'site' | 'branch' | 'customer';
export interface MoveInput {
  kind: MoveKind;
  ids: string[];
  /** site → id chi nhánh khách (hoặc `customer:<id>` để về khách, chưa gán chi nhánh);
   *  branch → id khách hàng; customer → id nhóm (null = ra khỏi nhóm). */
  to: string | null;
}

/** Cây Nhóm khách hàng > Khách hàng (MST, ký hợp đồng) > Chi nhánh (PGD) > Mục tiêu. */
@Injectable()
export class CustomerTreeService {
  constructor(private readonly audit: AuditService) {}
  private get db() {
    return getPrisma();
  }

  async tree(a: AuthContext): Promise<TreeGroup[]> {
    const canWrite = hasPermission(a.permissions, 'sites.write');
    const visible = {
      OR: [{ sites: { some: siteWhere(a.scope) } }, ...(canWrite ? [{ sites: { none: {} } }] : [])],
    };
    const customers = await this.db.customer.findMany({
      where: visible,
      include: {
        branches: {
          include: { _count: { select: { contracts: true, sites: true } } },
        },
        _count: { select: { contracts: true, sites: true, branches: true } },
      },
    });
    const sites = await this.db.site.findMany({
      where: { AND: [siteWhere(a.scope), { customerId: { in: customers.map((c) => c.id) } }] },
      select: {
        id: true,
        code: true,
        name: true,
        address: true,
        isActive: true,
        customerId: true,
        customerBranchId: true,
        radiusM: true,
        isSingleGuard: true,
        plannedPosts: true,
        plannedGuards: true,
        orgUnit: { select: { id: true, code: true, shortCode: true, name: true } },
        _count: {
          select: {
            contractLines: true,
            acceptances: true,
            userSites: true,
            assignments: true,
            roster: true,
            events: true,
            days: true,
            alerts: true,
            dispatchesFrom: true,
            dispatchesTo: true,
            handovers: true,
            inspections: true,
            complaints: true,
            incidents: true,
            commendations: true,
            costs: true,
          },
        },
      },
    });
    // Định biên (post_requirements) nằm dưới vị trí gác nên đếm riêng.
    const today = todayVn();
    const reqs = await this.db.postRequirement.findMany({
      where: { post: { siteId: { in: sites.map((s) => s.id) } } },
      select: {
        weekdays: true,
        headcount: true,
        fromDate: true,
        toDate: true,
        post: { select: { siteId: true } },
      },
    });
    const withReq = new Set(reqs.map((r) => r.post.siteId));
    // Định biên còn hiệu lực theo mục tiêu: số người hiện trên cây ưu tiên số này.
    const liveReqs = new Map<string, Parameters<typeof requiredGuards>[0][number][]>();
    for (const r of reqs) {
      const toDate = r.toDate?.toISOString().slice(0, 10) ?? null;
      if (toDate && toDate < today) continue;
      const row = {
        weekdays: r.weekdays,
        headcount: r.headcount,
        fromDate: r.fromDate.toISOString().slice(0, 10),
        toDate,
      };
      (liveReqs.get(r.post.siteId) ?? liveReqs.set(r.post.siteId, []).get(r.post.siteId)!).push(row);
    }
    // Số vị trí / số người theo hợp đồng đang hiệu lực (ưu tiên hơn số kế hoạch nhập tay).
    // Số người: định biên trước, chưa khai định biên mới lấy số lượng trên hợp đồng.
    const live = await this.db.contractLine.findMany({
      where: { siteId: { in: sites.map((s) => s.id) }, closedFrom: null, contract: { status: 'active' } },
      select: { siteId: true, serviceTypeId: true, positionName: true, quantity: true },
    });
    const byContract = new Map<string, { names: Set<string>; guards: number }>();
    for (const l of live) {
      const cur = byContract.get(l.siteId) ?? { names: new Set<string>(), guards: 0 };
      cur.names.add(`${l.serviceTypeId}|${l.positionName}`);
      cur.guards += l.quantity;
      byContract.set(l.siteId, cur);
    }
    const groups = await this.db.customerGroup.findMany({ orderBy: [{ sort: 'asc' }, { name: 'asc' }] });
    const out = new Map<string | null, TreeGroup>(
      groups.map((g) => [g.id, { id: g.id, name: g.name, shortCode: g.shortCode, customers: [] }]),
    );
    const sitesOf = new Map<string, typeof sites>();
    for (const s of sites.sort(byCode)) {
      const k = s.customerBranchId ?? `c:${s.customerId}`;
      (sitesOf.get(k) ?? sitesOf.set(k, []).get(k)!).push(s);
    }
    const slim = (s: (typeof sites)[number]): TreeSite => ({
      id: s.id,
      code: s.code,
      name: s.name,
      address: s.address,
      isActive: s.isActive,
      radiusM: s.radiusM,
      isSingleGuard: s.isSingleGuard,
      plannedPosts: byContract.get(s.id)?.names.size ?? s.plannedPosts,
      plannedGuards: liveReqs.has(s.id)
        ? requiredGuards(liveReqs.get(s.id)!, today)
        : (byContract.get(s.id)?.guards ?? s.plannedGuards),
      unit: s.orgUnit.name,
      unitId: s.orgUnit.id,
      unitCode: s.orgUnit.shortCode ?? s.orgUnit.code,
      canDelete: !withReq.has(s.id) && Object.values(s._count).every((n) => n === 0),
    });
    for (const c of customers.sort(byCode)) {
      const row: TreeCustomer = {
        id: c.id,
        code: c.code,
        name: c.name,
        shortName: c.shortName,
        taxCode: c.taxCode,
        contracts: c._count.contracts,
        canDelete: c._count.contracts === 0 && c._count.sites === 0 && c._count.branches === 0,
        looseSites: (sitesOf.get(`c:${c.id}`) ?? []).map(slim),
        branches: c.branches.sort(byCode).map((b) => ({
          id: b.id,
          code: b.code,
          name: b.name,
          kind: b.kind,
          contracts: b._count.contracts,
          canDelete: b._count.contracts === 0 && b._count.sites === 0,
          sites: (sitesOf.get(b.id) ?? []).map(slim),
        })),
      };
      const key = c.groupId ?? null;
      if (!out.has(key)) out.set(key, { id: key, name: null, customers: [] });
      out.get(key)!.customers.push(row);
    }
    const ungrouped = out.get(null);
    out.delete(null);
    const list = [...out.values()].filter((g) => g.customers.length > 0 || canWrite);
    if (ungrouped && ungrouped.customers.length > 0) list.push(ungrouped);
    return list;
  }

  async createGroup(a: AuthContext, input: { name: string; shortCode?: string | null }, ip?: string) {
    const { name } = input;
    const row = await uniq(
      this.db.customerGroup.create({ data: { name: name.trim(), shortCode: input.shortCode ?? null } }),
      'Nhóm khách hàng hoặc mã ngắn đã tồn tại',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer_group.create',
      entity: 'customer_group',
      entityId: row.id,
      after: { name, shortCode: row.shortCode },
      ip,
    });
    return row;
  }

  async renameGroup(
    a: AuthContext,
    id: string,
    input: { name: string; shortCode?: string | null },
    ip?: string,
  ) {
    const { name } = input;
    const before = found(await this.db.customerGroup.findUnique({ where: { id } }));
    const row = await uniq(
      this.db.customerGroup.update({
        where: { id },
        data: { name: name.trim(), shortCode: input.shortCode },
      }),
      'Nhóm khách hàng hoặc mã ngắn đã tồn tại',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer_group.update',
      entity: 'customer_group',
      entityId: id,
      before: { name: before.name, shortCode: before.shortCode },
      after: { name, shortCode: row.shortCode },
      ip,
    });
    return row;
  }

  async deleteGroup(a: AuthContext, id: string, ip?: string) {
    const g = found(await this.db.customerGroup.findUnique({ where: { id } }));
    const n = await this.db.customer.count({ where: { groupId: id } });
    if (n > 0)
      throw new ConflictException({
        code: 'has_children',
        message: `Không xóa được nhóm vì còn ${n} khách hàng. Chuyển khách sang nhóm khác trước.`,
      });
    await this.db.customerGroup.delete({ where: { id } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer_group.delete',
      entity: 'customer_group',
      entityId: id,
      before: { name: g.name },
      ip,
    });
  }

  /** Xóa chi nhánh khách chưa có mục tiêu và hợp đồng nào. */
  async deleteBranch(a: AuthContext, id: string, ip?: string) {
    const b = found(await this.db.customerBranch.findUnique({ where: { id } }));
    const [sites, contracts] = await Promise.all([
      this.db.site.count({ where: { customerBranchId: id } }),
      this.db.contract.count({ where: { customerBranchId: id } }),
    ]);
    if (sites > 0 || contracts > 0)
      throw new ConflictException({
        code: 'has_children',
        message: `Không xóa được chi nhánh vì còn ${sites} mục tiêu và ${contracts} hợp đồng.`,
      });
    await this.db.customerBranch.delete({ where: { id } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer_branch.delete',
      entity: 'customer_branch',
      entityId: id,
      before: { code: b.code, name: b.name, customerId: b.customerId },
      ip,
    });
  }

  /**
   * Di chuyển trên cây. Mục tiêu đổi chi nhánh (và khách nếu sang khách khác); chi nhánh đổi khách kèm mục tiêu
   * và hợp đồng của nó; khách đổi nhóm. Mọi thay đổi chạy trong một transaction và ghi nhật ký.
   */
  async move(a: AuthContext, input: MoveInput, ip?: string) {
    const ids = [...new Set(input.ids)];
    if (ids.length === 0) throw new BadRequestException('Chưa chọn mục nào');
    // Chuyển sang khách khác đổi quan hệ hợp đồng: chỉ quản trị hệ thống (như đổi khách của mục tiêu). Đổi nhóm thì sites.write.
    if (input.kind !== 'customer' && !a.permissions.includes('*') && !(await this.sameCustomerMove(input)))
      throw new ForbiddenException(
        'Chỉ quản trị hệ thống được chuyển mục tiêu hoặc chi nhánh sang khách hàng khác',
      );
    const result = await this.db.$transaction(async (tx) => {
      if (input.kind === 'customer') {
        if (input.to)
          found(
            await tx.customerGroup.findUnique({ where: { id: input.to } }),
            'Nhóm khách hàng không tồn tại',
          );
        const r = await tx.customer.updateMany({ where: { id: { in: ids } }, data: { groupId: input.to } });
        return { moved: r.count, contractsMoved: 0 };
      }
      if (input.kind === 'branch') {
        if (!input.to) throw new BadRequestException('Chọn khách hàng nhận chi nhánh');
        const target = found(
          await tx.customer.findUnique({ where: { id: input.to } }),
          'Khách hàng không tồn tại',
        );
        const branches = await tx.customerBranch.findMany({ where: { id: { in: ids } } });
        if (branches.length !== ids.length) throw new BadRequestException('Có chi nhánh không tồn tại');
        let contractsMoved = 0;
        for (const b of branches) {
          if (b.customerId === target.id) continue;
          const clash = await tx.customerBranch.findUnique({
            where: { customerId_code: { customerId: target.id, code: b.code } },
          });
          if (clash) throw new ConflictException(`Khách "${target.name}" đã có chi nhánh mã ${b.code}`);
          await tx.customerBranch.update({ where: { id: b.id }, data: { customerId: target.id } });
          await tx.site.updateMany({ where: { customerBranchId: b.id }, data: { customerId: target.id } });
          contractsMoved += (
            await tx.contract.updateMany({
              where: { customerBranchId: b.id },
              data: { customerId: target.id },
            })
          ).count;
        }
        return { moved: branches.length, contractsMoved };
      }
      // site
      const to = input.to ?? '';
      let customerId: string;
      let branchId: string | null = null;
      if (to.startsWith('customer:')) {
        customerId = found(
          await tx.customer.findUnique({ where: { id: to.slice(9) } }),
          'Khách hàng không tồn tại',
        ).id;
      } else {
        const b = found(await tx.customerBranch.findUnique({ where: { id: to } }), 'Chi nhánh không tồn tại');
        customerId = b.customerId;
        branchId = b.id;
      }
      // Hợp đồng đi theo mục tiêu: chỉ khi mọi mục tiêu của hợp đồng đều chuyển cùng hoặc đã ở khách đích.
      const lines = await tx.contractLine.findMany({
        where: { siteId: { in: ids } },
        select: { contractId: true },
        distinct: ['contractId'],
      });
      const contractIds = lines.map((l) => l.contractId);
      const conflicts: string[] = [];
      for (const c of await tx.contract.findMany({
        where: { id: { in: contractIds } },
        select: {
          id: true,
          number: true,
          customerId: true,
          lines: { select: { siteId: true, site: { select: { customerId: true } } } },
        },
      })) {
        const stay = c.lines.filter((l) => !ids.includes(l.siteId) && l.site.customerId !== customerId);
        if (stay.length > 0) conflicts.push(c.number);
      }
      if (conflicts.length)
        throw new ConflictException(
          `Hợp đồng ${conflicts.slice(0, 5).join(', ')}${conflicts.length > 5 ? '…' : ''} còn mục tiêu khác chưa chuyển cùng. Chọn thêm các mục tiêu đó hoặc tách hợp đồng trước.`,
        );
      const r = await tx.site.updateMany({
        where: { id: { in: ids } },
        data: { customerId, customerBranchId: branchId, groupName: null },
      });
      let contractsMoved = 0;
      if (contractIds.length)
        contractsMoved = (
          await tx.contract.updateMany({
            where: { id: { in: contractIds } },
            data: { customerId, customerBranchId: branchId },
          })
        ).count;
      return { moved: r.count, contractsMoved };
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer_tree.move',
      entity: input.kind,
      entityId: ids[0]!,
      after: { ...input, ...result },
      ip,
    });
    return result;
  }

  /** Mục tiêu chuyển trong cùng một khách (chỉ đổi chi nhánh) thì không cần quyền quản trị. */
  private async sameCustomerMove(input: MoveInput): Promise<boolean> {
    if (input.kind !== 'site') return false;
    const to = input.to ?? '';
    const targetCustomer = to.startsWith('customer:')
      ? to.slice(9)
      : (await this.db.customerBranch.findUnique({ where: { id: to } }))?.customerId;
    if (!targetCustomer) return false;
    return (
      (await this.db.site.count({
        where: { id: { in: input.ids }, customerId: { not: targetCustomer } },
      })) === 0
    );
  }
}
