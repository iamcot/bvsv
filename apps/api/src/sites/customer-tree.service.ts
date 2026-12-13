import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { hasPermission } from '@bvsv/shared';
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
}
export interface TreeBranch {
  id: string;
  code: string;
  name: string;
  kind: 'head_office' | 'branch';
  contracts: number;
  sites: TreeSite[];
}
export interface TreeCustomer {
  id: string;
  code: string;
  name: string;
  taxCode: string | null;
  contracts: number;
  /** Mục tiêu của khách chưa gán chi nhánh. */
  looseSites: TreeSite[];
  branches: TreeBranch[];
}
export interface TreeGroup {
  /** null = khách lẻ chưa vào nhóm nào. */
  id: string | null;
  name: string | null;
  customers: TreeCustomer[];
}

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
    const visible = { OR: [{ sites: { some: siteWhere(a.scope) } }, ...(canWrite ? [{ sites: { none: {} } }] : [])] };
    const customers = await this.db.customer.findMany({
      where: visible,
      orderBy: { name: 'asc' },
      include: {
        branches: { orderBy: [{ kind: 'asc' }, { name: 'asc' }], include: { _count: { select: { contracts: true } } } },
        _count: { select: { contracts: true } },
      },
    });
    const sites = await this.db.site.findMany({
      where: { AND: [siteWhere(a.scope), { customerId: { in: customers.map((c) => c.id) } }] },
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true, address: true, isActive: true, customerId: true, customerBranchId: true },
    });
    const groups = await this.db.customerGroup.findMany({ orderBy: [{ sort: 'asc' }, { name: 'asc' }] });
    const out = new Map<string | null, TreeGroup>(
      groups.map((g) => [g.id, { id: g.id, name: g.name, customers: [] }]),
    );
    const sitesOf = new Map<string, typeof sites>();
    for (const s of sites) {
      const k = s.customerBranchId ?? `c:${s.customerId}`;
      (sitesOf.get(k) ?? sitesOf.set(k, []).get(k)!).push(s);
    }
    const slim = (s: (typeof sites)[number]): TreeSite => ({
      id: s.id,
      code: s.code,
      name: s.name,
      address: s.address,
      isActive: s.isActive,
    });
    for (const c of customers) {
      const row: TreeCustomer = {
        id: c.id,
        code: c.code,
        name: c.name,
        taxCode: c.taxCode,
        contracts: c._count.contracts,
        looseSites: (sitesOf.get(`c:${c.id}`) ?? []).map(slim),
        branches: c.branches.map((b) => ({
          id: b.id,
          code: b.code,
          name: b.name,
          kind: b.kind,
          contracts: b._count.contracts,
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

  async createGroup(a: AuthContext, name: string, ip?: string) {
    const row = await uniq(this.db.customerGroup.create({ data: { name: name.trim() } }), 'Nhóm khách hàng đã tồn tại');
    await this.audit.append({ actorUserId: a.user.id, action: 'customer_group.create', entity: 'customer_group', entityId: row.id, after: { name }, ip });
    return row;
  }

  async renameGroup(a: AuthContext, id: string, name: string, ip?: string) {
    const before = found(await this.db.customerGroup.findUnique({ where: { id } }));
    const row = await uniq(this.db.customerGroup.update({ where: { id }, data: { name: name.trim() } }), 'Nhóm khách hàng đã tồn tại');
    await this.audit.append({ actorUserId: a.user.id, action: 'customer_group.update', entity: 'customer_group', entityId: id, before: { name: before.name }, after: { name }, ip });
    return row;
  }

  async deleteGroup(a: AuthContext, id: string, ip?: string) {
    const g = found(await this.db.customerGroup.findUnique({ where: { id } }));
    const n = await this.db.customer.count({ where: { groupId: id } });
    if (n > 0)
      throw new ConflictException({ code: 'has_children', message: `Không xóa được nhóm vì còn ${n} khách hàng. Chuyển khách sang nhóm khác trước.` });
    await this.db.customerGroup.delete({ where: { id } });
    await this.audit.append({ actorUserId: a.user.id, action: 'customer_group.delete', entity: 'customer_group', entityId: id, before: { name: g.name }, ip });
  }

  /**
   * Di chuyển trên cây. Mục tiêu đổi chi nhánh (và khách nếu sang khách khác); chi nhánh đổi khách kèm mục tiêu
   * và hợp đồng của nó; khách đổi nhóm. Mọi thay đổi chạy trong một transaction và ghi nhật ký.
   */
  async move(a: AuthContext, input: MoveInput, ip?: string) {
    const ids = [...new Set(input.ids)];
    if (ids.length === 0) throw new BadRequestException('Chưa chọn mục nào');
    const result = await this.db.$transaction(async (tx) => {
      if (input.kind === 'customer') {
        if (input.to) found(await tx.customerGroup.findUnique({ where: { id: input.to } }), 'Nhóm khách hàng không tồn tại');
        const r = await tx.customer.updateMany({ where: { id: { in: ids } }, data: { groupId: input.to } });
        return { moved: r.count, contractsMoved: 0 };
      }
      if (input.kind === 'branch') {
        if (!input.to) throw new BadRequestException('Chọn khách hàng nhận chi nhánh');
        const target = found(await tx.customer.findUnique({ where: { id: input.to } }), 'Khách hàng không tồn tại');
        const branches = await tx.customerBranch.findMany({ where: { id: { in: ids } } });
        if (branches.length !== ids.length) throw new BadRequestException('Có chi nhánh không tồn tại');
        let contractsMoved = 0;
        for (const b of branches) {
          if (b.customerId === target.id) continue;
          const clash = await tx.customerBranch.findUnique({ where: { customerId_code: { customerId: target.id, code: b.code } } });
          if (clash) throw new ConflictException(`Khách "${target.name}" đã có chi nhánh mã ${b.code}`);
          await tx.customerBranch.update({ where: { id: b.id }, data: { customerId: target.id } });
          await tx.site.updateMany({ where: { customerBranchId: b.id }, data: { customerId: target.id } });
          contractsMoved += (await tx.contract.updateMany({ where: { customerBranchId: b.id }, data: { customerId: target.id } })).count;
        }
        return { moved: branches.length, contractsMoved };
      }
      // site
      const to = input.to ?? '';
      let customerId: string;
      let branchId: string | null = null;
      if (to.startsWith('customer:')) {
        customerId = found(await tx.customer.findUnique({ where: { id: to.slice(9) } }), 'Khách hàng không tồn tại').id;
      } else {
        const b = found(await tx.customerBranch.findUnique({ where: { id: to } }), 'Chi nhánh không tồn tại');
        customerId = b.customerId;
        branchId = b.id;
      }
      const r = await tx.site.updateMany({
        where: { id: { in: ids } },
        data: { customerId, customerBranchId: branchId, groupName: null },
      });
      return { moved: r.count, contractsMoved: 0 };
    });
    await this.audit.append({ actorUserId: a.user.id, action: 'customer_tree.move', entity: input.kind, entityId: ids[0]!, after: { ...input, ...result }, ip });
    return result;
  }
}
