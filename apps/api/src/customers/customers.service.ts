import { Injectable } from '@nestjs/common';
import type { Scope } from '@bvsv/shared';
import { getPrisma } from '../prisma/prisma.js';
import { siteWhere } from '../scope/scope-where.js';

export interface SiteRow {
  id: string;
  code: string;
  name: string;
  address: string | null;
  plannedPosts: number | null;
  plannedGuards: number | null;
  radiusM: number;
  isSingleGuard: boolean;
  guards: number;
  unit: { code: string; name: string };
}
export interface CustomerBranchRow {
  /** Chi nhánh của khách hàng (vd. "Tiền Giang"); null = chưa phân chi nhánh. */
  name: string | null;
  sites: SiteRow[];
}
export interface CustomerRow {
  id: string;
  code: string;
  name: string;
  branches: CustomerBranchRow[];
}

@Injectable()
export class CustomersService {
  /** Khách hàng → chi nhánh của khách → mục tiêu, chỉ gồm mục tiêu trong phạm vi người dùng. */
  async list(scope: Scope): Promise<CustomerRow[]> {
    const prisma = getPrisma();
    const sites = await prisma.site.findMany({
      where: { AND: [siteWhere(scope), { isActive: true }] },
      orderBy: [{ customer: { name: 'asc' } }, { groupName: 'asc' }, { name: 'asc' }],
      include: {
        customer: { select: { id: true, code: true, name: true } },
        orgUnit: { select: { code: true, name: true } },
      },
    });
    const counts = await prisma.assignment.groupBy({
      by: ['siteId'],
      where: { siteId: { in: sites.map((s) => s.id) }, toDate: null },
      _count: { _all: true },
    });
    const guards = new Map(counts.map((c) => [c.siteId, c._count._all]));
    const byCustomer = new Map<string, CustomerRow>();
    for (const s of sites) {
      let c = byCustomer.get(s.customer.id);
      if (!c) {
        c = { ...s.customer, branches: [] };
        byCustomer.set(s.customer.id, c);
      }
      let b = c.branches.find((x) => x.name === s.groupName);
      if (!b) {
        b = { name: s.groupName, sites: [] };
        c.branches.push(b);
      }
      b.sites.push({
        id: s.id,
        code: s.code,
        name: s.name,
        address: s.address,
        plannedPosts: s.plannedPosts,
        plannedGuards: s.plannedGuards,
        radiusM: s.radiusM,
        isSingleGuard: s.isSingleGuard,
        guards: guards.get(s.id) ?? 0,
        unit: s.orgUnit,
      });
    }
    return [...byCustomer.values()];
  }
}
