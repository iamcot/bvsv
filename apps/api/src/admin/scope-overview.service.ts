import { Inject, Injectable } from '@nestjs/common';
import { resolveScope, type Scope } from '@bvsv/shared';
import { ACCESS_REPO, type AccessRepo } from '../auth/access.repo.js';
import { found, paged, skipTake } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere } from '../scope/scope-where.js';

export interface OverviewQuery {
  q?: string;
  page: number;
  pageSize: number;
}

const MAX_VIEWER_CANDIDATES = 300;

/** Màn "Phạm vi quản lý dữ liệu": ai thấy đơn vị, mục tiêu, nhân sự nào và vì sao. Chỉ đọc. */
@Injectable()
export class ScopeOverviewService {
  constructor(@Inject(ACCESS_REPO) private readonly access: AccessRepo) {}
  private get db() {
    return getPrisma();
  }

  /** Người dùng thấy được, cùng quy tắc với màn Quản lý tài khoản. */
  private visible(a: AuthContext) {
    if (a.permissions.includes('*')) return { status: { not: 'deleted' as const } };
    return {
      status: { not: 'deleted' as const },
      OR: [
        { roles: { some: { orgUnitId: { in: [...a.scope.unitIds] } } } },
        { sites: { some: { siteId: { in: [...a.scope.siteIds] } } } },
      ],
    };
  }

  private async scopeOf(userId: string, at = new Date()): Promise<Scope> {
    return resolveScope(await this.access.scopeInputOf(userId, at), at);
  }

  async users(a: AuthContext, q: OverviewQuery) {
    const term = q.q?.trim();
    const where = {
      AND: [
        this.visible(a),
        term
          ? {
              OR: [
                { username: { contains: term } },
                { fullName: { contains: term } },
                { phone: { contains: term } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.db.user.findMany({
        where,
        orderBy: { username: 'asc' },
        ...skipTake(q),
        select: {
          id: true,
          username: true,
          fullName: true,
          status: true,
          roles: {
            select: { role: { select: { code: true, name: true } }, orgUnit: { select: { name: true } } },
          },
        },
      }),
      this.db.user.count({ where }),
    ]);
    const now = new Date();
    const items = await Promise.all(
      rows.map(async (u) => {
        const scope = await this.scopeOf(u.id, now);
        return {
          id: u.id,
          username: u.username,
          fullName: u.fullName,
          status: u.status,
          roles: u.roles.map((r) => ({ code: r.role.code, name: r.role.name, unit: r.orgUnit.name })),
          units: scope.unitIds.size,
          sites: scope.siteIds.size,
          employees:
            u.status === 'active' ? await this.db.employee.count({ where: employeeWhere(scope) }) : 0,
        };
      }),
    );
    return paged(items, total, q);
  }

  /** Chi tiết vì sao một người thấy dữ liệu: vai trò, mục tiêu giao riêng, ủy quyền đang nhận, kết quả cuối. */
  async userDetail(a: AuthContext, id: string) {
    const user = found(
      await this.db.user.findFirst({
        where: { AND: [{ id }, this.visible(a)] },
        select: {
          id: true,
          username: true,
          fullName: true,
          status: true,
          roles: {
            select: {
              role: { select: { code: true, name: true } },
              orgUnit: { select: { id: true, name: true } },
            },
          },
          sites: { select: { fromDate: true, toDate: true, site: { select: { code: true, name: true } } } },
        },
      }),
      'Không tìm thấy tài khoản',
    );
    const now = new Date();
    const scope = await this.scopeOf(id, now);
    const [delegations, units, sites, employees] = await Promise.all([
      this.db.delegation.findMany({
        where: { toUserId: id, fromAt: { lte: now }, toAt: { gt: now } },
        select: { toAt: true, reason: true, from: { select: { username: true, fullName: true } } },
      }),
      this.db.orgUnit.findMany({
        where: { id: { in: [...scope.unitIds] } },
        orderBy: [{ kind: 'asc' }, { code: 'asc' }],
        select: { code: true, name: true, kind: true },
      }),
      this.db.site.findMany({
        where: { id: { in: [...scope.siteIds] } },
        orderBy: { code: 'asc' },
        take: 300,
        select: { code: true, name: true, orgUnit: { select: { name: true } } },
      }),
      this.db.employee.count({ where: employeeWhere(scope) }),
    ]);
    return {
      user: { id: user.id, username: user.username, fullName: user.fullName, status: user.status },
      roles: user.roles.map((r) => ({ code: r.role.code, name: r.role.name, unit: r.orgUnit.name })),
      assignedSites: user.sites.map((s) => ({
        code: s.site.code,
        name: s.site.name,
        from: s.fromDate.toISOString().slice(0, 10),
        to: s.toDate ? s.toDate.toISOString().slice(0, 10) : null,
      })),
      delegations: delegations.map((d) => ({
        from: d.from.fullName,
        fromUsername: d.from.username,
        until: d.toAt.toISOString(),
        reason: d.reason,
      })),
      effective: {
        unitCount: scope.unitIds.size,
        siteCount: scope.siteIds.size,
        employeeCount: employees,
        units,
        sites: sites.map((s) => ({ code: s.code, name: s.name, unit: s.orgUnit.name })),
        sitesTruncated: scope.siteIds.size > sites.length,
      },
    };
  }

  /** Ngược lại: ai đang thấy một mục tiêu / một đơn vị. */
  async viewers(a: AuthContext, target: { siteId?: string; unitId?: string }) {
    const candidates = await this.db.user.findMany({
      where: { AND: [this.visible(a), { status: 'active' }] },
      orderBy: { username: 'asc' },
      take: MAX_VIEWER_CANDIDATES,
      select: {
        id: true,
        username: true,
        fullName: true,
        roles: { select: { role: { select: { name: true } } } },
      },
    });
    const now = new Date();
    const out: { id: string; username: string; fullName: string; roles: string[] }[] = [];
    for (const u of candidates) {
      const s = await this.scopeOf(u.id, now);
      const sees = target.siteId
        ? s.siteIds.has(target.siteId)
        : target.unitId
          ? s.unitIds.has(target.unitId)
          : false;
      if (sees)
        out.push({
          id: u.id,
          username: u.username,
          fullName: u.fullName,
          roles: [...new Set(u.roles.map((r) => r.role.name))],
        });
    }
    return { items: out, checked: candidates.length, truncated: candidates.length === MAX_VIEWER_CANDIDATES };
  }

  /** Danh sách chọn cho ô tìm "ai thấy mục tiêu/đơn vị này". */
  async pickers(a: AuthContext, term: string) {
    const t = term.trim();
    if (!t) return { sites: [], units: [] };
    const admin = a.permissions.includes('*');
    const [sites, units] = await Promise.all([
      this.db.site.findMany({
        where: {
          AND: [
            admin ? {} : { id: { in: [...a.scope.siteIds] } },
            { OR: [{ code: { contains: t } }, { name: { contains: t } }] },
          ],
        },
        take: 15,
        orderBy: { code: 'asc' },
        select: { id: true, code: true, name: true },
      }),
      this.db.orgUnit.findMany({
        where: {
          AND: [
            admin ? {} : { id: { in: [...a.scope.unitIds] } },
            { OR: [{ code: { contains: t } }, { name: { contains: t } }] },
          ],
        },
        take: 15,
        orderBy: { code: 'asc' },
        select: { id: true, code: true, name: true },
      }),
    ]);
    return { sites, units };
  }
}
