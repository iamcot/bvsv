import { workDateOf } from './time.js';

/**
 * Phạm vi quyền (ADR 0001 §3, docs/04 §4.1). Hàm thuần: không đụng DB/Nest, test kín bằng ma trận quyền.
 * Loader ở API đọc dữ liệu rồi gọi resolveScope; mọi truy vấn nghiệp vụ nhận Scope bắt buộc.
 */

/** `unit`: vai trò có quyền cấp đơn vị (thấy mọi mục tiêu của nhánh). `site`: chỉ thấy mục tiêu được giao riêng. */
export type ScopeLevel = 'unit' | 'site';

export const ROLE_SCOPE_LEVEL: Readonly<Record<string, ScopeLevel>> = {
  admin: 'unit',
  leadership: 'unit',
  hr_head: 'unit',
  hr_branch: 'unit',
  accountant: 'unit',
  field_officer: 'site',
  site_commander: 'site',
};

export interface UnitNode {
  id: string;
  parentId: string | null;
}
export interface SiteNode {
  id: string;
  orgUnitId: string;
}
export interface RoleGrant {
  roleCode: string;
  orgUnitId: string;
}
export interface SiteGrant {
  siteId: string;
  /** YYYY-MM-DD (ngày công theo giờ VN) */
  fromDate: string;
  toDate: string | null;
}
export interface Grants {
  roles: RoleGrant[];
  userSites: SiteGrant[];
}
export interface DelegationGrant {
  fromAt: Date;
  toAt: Date;
  /** Quyền của người ủy quyền (không ủy quyền chuỗi). */
  grants: Grants;
}

export interface ScopeInput {
  userId: string;
  units: UnitNode[];
  sites: SiteNode[];
  own: Grants;
  delegations: DelegationGrant[];
}

export interface Scope {
  userId: string;
  at: Date;
  /** Đơn vị (nhánh cây) mà người dùng quản lý qua vai trò cấp đơn vị, gồm cả con cháu. */
  unitIds: ReadonlySet<string>;
  /** Mọi mục tiêu thấy được: giao riêng + thuộc đơn vị + nhận qua ủy quyền. */
  siteIds: ReadonlySet<string>;
}

function descendants(units: UnitNode[], rootIds: Iterable<string>): Set<string> {
  const children = new Map<string, string[]>();
  for (const u of units) {
    if (u.parentId) children.set(u.parentId, [...(children.get(u.parentId) ?? []), u.id]);
  }
  const out = new Set<string>();
  const stack = [...rootIds];
  while (stack.length) {
    const id = stack.pop() as string;
    if (out.has(id)) continue;
    out.add(id);
    stack.push(...(children.get(id) ?? []));
  }
  return out;
}

function addGrants(
  g: Grants,
  workDate: string,
  units: UnitNode[],
  sites: SiteNode[],
  unitIds: Set<string>,
  siteIds: Set<string>,
): void {
  const unitRoots = g.roles.filter((r) => ROLE_SCOPE_LEVEL[r.roleCode] === 'unit').map((r) => r.orgUnitId);
  const tree = descendants(units, unitRoots);
  for (const id of tree) unitIds.add(id);
  for (const s of sites) if (tree.has(s.orgUnitId)) siteIds.add(s.id);
  const known = new Set(sites.map((s) => s.id));
  for (const us of g.userSites) {
    const active = us.fromDate <= workDate && (us.toDate === null || us.toDate >= workDate);
    if (active && known.has(us.siteId)) siteIds.add(us.siteId);
  }
}

export function resolveScope(input: ScopeInput, at: Date): Scope {
  const workDate = workDateOf(at);
  const unitIds = new Set<string>();
  const siteIds = new Set<string>();
  addGrants(input.own, workDate, input.units, input.sites, unitIds, siteIds);
  for (const d of input.delegations) {
    if (d.fromAt <= at && at < d.toAt)
      addGrants(d.grants, workDate, input.units, input.sites, unitIds, siteIds);
  }
  return { userId: input.userId, at, unitIds, siteIds };
}

export const siteInScope = (scope: Scope, siteId: string): boolean => scope.siteIds.has(siteId);

export interface EmployeeFacts {
  orgUnitId: string;
  /** Mục tiêu có biên chế hiệu lực tại thời điểm của scope. */
  assignedSiteIds: readonly string[];
  /** Mục tiêu nhận điều động đang `active` tại thời điểm của scope. */
  dispatchedToSiteIds: readonly string[];
}

/** Nhân viên thấy được nếu thuộc đơn vị mình quản lý, hoặc có biên chế/điều động tới mục tiêu trong phạm vi. */
export function employeeInScope(scope: Scope, e: EmployeeFacts): boolean {
  return (
    scope.unitIds.has(e.orgUnitId) ||
    e.assignedSiteIds.some((s) => scope.siteIds.has(s)) ||
    e.dispatchedToSiteIds.some((s) => scope.siteIds.has(s))
  );
}

export const hasPermission = (permissions: readonly string[], needed: string): boolean =>
  permissions.includes('*') || permissions.includes(needed);

/** Đơn vị gốc và mọi đơn vị con cháu (chỉ trong danh sách `units`). */
export function unitSubtree(units: readonly UnitNode[], rootId: string): Set<string> {
  return descendants([...units], [rootId]);
}

/**
 * "Phạm vi làm việc": thu hẹp scope về một nhánh cây (miền / chi nhánh) để danh sách chỉ hiện phần người dùng
 * đang lo. Luôn là giao với scope gốc, nên không bao giờ mở rộng quyền.
 */
export function narrowScope(
  scope: Scope,
  units: readonly UnitNode[],
  sites: readonly SiteNode[],
  unitId: string,
): Scope {
  const tree = unitSubtree(units, unitId);
  const unitIds = new Set([...scope.unitIds].filter((id) => tree.has(id)));
  const siteUnit = new Map(sites.map((s) => [s.id, s.orgUnitId]));
  const siteIds = new Set([...scope.siteIds].filter((id) => tree.has(siteUnit.get(id) ?? '')));
  return { userId: scope.userId, at: scope.at, unitIds, siteIds };
}

/**
 * Đơn vị "nhà" để lọc sẵn: đơn vị sâu nhất chứa mọi vai trò cấp đơn vị của người dùng (tổ tiên chung gần nhất).
 * Vai trò ở gốc công ty (admin toàn hệ thống) hoặc không có vai trò cấp đơn vị → null (không lọc).
 */
export function homeUnitOf(units: readonly UnitNode[], roles: readonly RoleGrant[]): string | null {
  const roots = [
    ...new Set(roles.filter((r) => ROLE_SCOPE_LEVEL[r.roleCode] === 'unit').map((r) => r.orgUnitId)),
  ];
  if (roots.length === 0) return null;
  const parent = new Map(units.map((u) => [u.id, u.parentId]));
  const chain = (id: string): string[] => {
    const out: string[] = [];
    for (let cur: string | null | undefined = id; cur && !out.includes(cur); cur = parent.get(cur))
      out.push(cur);
    return out.reverse(); // gốc → đơn vị
  };
  const chains = roots.map(chain);
  let common: string | null = null;
  for (let i = 0; ; i++) {
    const id = chains[0]![i];
    if (!id || !chains.every((c) => c[i] === id)) break;
    common = id;
  }
  if (!common || !parent.get(common)) return null; // gốc công ty = thấy hết
  return common;
}
