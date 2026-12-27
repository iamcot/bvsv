import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { hashPassword } from '@bvsv/db';
import { AuditService } from '../audit/audit.service.js';
import { LoginThrottle } from '../auth/login-throttle.js';
import { SessionRevocations } from '../auth/session-revocations.js';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, paged, skipTake, toDate, uniq } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import { AuthContextService, type AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere } from '../scope/scope-where.js';

/** Vai trò mà người không phải quản trị hệ thống được cấp (chống nâng quyền: không cấp vai trò ngang/cao hơn mình). */
export const DELEGABLE_ROLES = ['hr_branch', 'field_officer', 'site_commander', 'accountant'] as const;
const SITE_ROLES = new Set(['field_officer', 'site_commander']);

export interface RoleGrant {
  roleCode: string;
  orgUnitId: string;
}
export interface SiteGrant {
  siteId: string;
  fromDate: string;
  toDate?: string | null;
}
export interface CreateUser {
  username: string;
  fullName: string;
  phone?: string;
  employeeId?: string;
  password?: string;
  roles: RoleGrant[];
  sites?: SiteGrant[];
}
export interface UpdateUser {
  fullName?: string;
  phone?: string | null;
  employeeId?: string | null;
  roles?: RoleGrant[];
  sites?: SiteGrant[];
}
export interface ListUsers {
  page: number;
  pageSize: number;
  q?: string;
  status?: 'active' | 'locked';
  roleCode?: string;
  /** true: chỉ tài khoản chưa có vai trò nào (chờ cấp quyền). */
  noRole?: boolean;
}

const generatePassword = (): string => randomBytes(9).toString('base64url');
const rowInclude = {
  roles: { include: { role: { select: { code: true } } } },
  sites: true,
} as const;

/**
 * Quản lý tài khoản (F-01..F-04). Người thao tác chỉ thấy/sửa tài khoản có vai trò thuộc đơn vị hoặc được giao mục tiêu
 * trong phạm vi của mình; chỉ quản trị hệ thống (`*`) cấp được mọi vai trò, người khác chỉ cấp DELEGABLE_ROLES.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly audit: AuditService,
    private readonly ctx: AuthContextService,
    private readonly throttle: LoginThrottle,
    private readonly revoked: SessionRevocations,
    private readonly clock: Clock,
    @Inject(AUTH_CONFIG) private readonly cfg: AuthConfig,
  ) {}
  private get db() {
    return getPrisma();
  }

  private isAdmin = (a: AuthContext) => a.permissions.includes('*');

  private visible(a: AuthContext) {
    if (this.isAdmin(a)) return { status: { not: 'deleted' as const } };
    return {
      status: { not: 'deleted' as const },
      OR: [
        { roles: { some: { orgUnitId: { in: [...a.scope.unitIds] } } } },
        { sites: { some: { siteId: { in: [...a.scope.siteIds] } } } },
        // tài khoản tự đăng ký chưa có vai trò: thấy được nếu nhân viên gắn kèm thuộc phạm vi
        { roles: { none: {} }, sites: { none: {} }, employee: { is: employeeWhere(a.scope) } },
      ],
    };
  }

  private view(u: {
    id: string;
    username: string;
    fullName: string;
    phone: string | null;
    status: string;
    mustChangePassword: boolean;
    employeeId: string | null;
    lastLoginAt: Date | null;
    createdAt: Date;
    roles: { orgUnitId: string; role: { code: string } }[];
    sites: { siteId: string; fromDate: Date; toDate: Date | null }[];
  }) {
    return {
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      phone: u.phone,
      status: u.status,
      mustChangePassword: u.mustChangePassword,
      employeeId: u.employeeId,
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
      roles: u.roles.map((r) => ({ roleCode: r.role.code, orgUnitId: r.orgUnitId })),
      sites: u.sites.map((s) => ({
        siteId: s.siteId,
        fromDate: fromDate(s.fromDate),
        toDate: s.toDate ? fromDate(s.toDate) : null,
      })),
    };
  }

  private async load(a: AuthContext, id: string) {
    return found(
      await this.db.user.findFirst({ where: { AND: [{ id }, this.visible(a)] }, include: rowInclude }),
      'Không tìm thấy tài khoản',
    );
  }

  async listRoles(a: AuthContext) {
    const roles = await this.db.role.findMany({ orderBy: { code: 'asc' } });
    const admin = this.isAdmin(a);
    return roles.map((r) => ({
      code: r.code,
      name: r.name,
      permissions: r.permissions as string[],
      assignable: admin || (DELEGABLE_ROLES as readonly string[]).includes(r.code),
      siteScoped: SITE_ROLES.has(r.code),
    }));
  }

  async list(a: AuthContext, q: ListUsers) {
    const term = q.q?.trim();
    const where = {
      AND: [
        this.visible(a),
        q.status ? { status: q.status } : {},
        q.noRole ? { roles: { none: {} } } : {},
        q.roleCode ? { roles: { some: { role: { code: q.roleCode } } } } : {},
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
      this.db.user.findMany({ where, include: rowInclude, orderBy: { username: 'asc' }, ...skipTake(q) }),
      this.db.user.count({ where }),
    ]);
    return paged(
      rows.map((r) => this.view(r)),
      total,
      q,
    );
  }

  async get(a: AuthContext, id: string) {
    return this.view(await this.load(a, id));
  }

  /** Kiểm tra bộ cấp quyền/mục tiêu mới nằm trong quyền hạn người cấp; trả id vai trò. */
  private async checkGrants(a: AuthContext, roles: RoleGrant[], sites: SiteGrant[], enforceSiteRole = true) {
    const admin = this.isAdmin(a);
    const codes = [...new Set(roles.map((r) => r.roleCode))];
    const roleRows = await this.db.role.findMany({ where: { code: { in: codes } } });
    const roleId = new Map(roleRows.map((r) => [r.code, r.id]));
    for (const g of roles) {
      if (!roleId.has(g.roleCode)) throw new BadRequestException(`Vai trò không tồn tại: ${g.roleCode}`);
      if (!admin && !(DELEGABLE_ROLES as readonly string[]).includes(g.roleCode))
        throw new ForbiddenException(`Không được cấp vai trò ${g.roleCode}`);
      if (!admin && !a.scope.unitIds.has(g.orgUnitId))
        throw new ForbiddenException('Đơn vị nằm ngoài phạm vi của bạn');
    }
    if (admin) {
      const n = await this.db.orgUnit.count({
        where: { id: { in: [...new Set(roles.map((r) => r.orgUnitId))] } },
      });
      if (n !== new Set(roles.map((r) => r.orgUnitId)).size)
        throw new BadRequestException('Đơn vị không tồn tại');
    }
    const siteIds = [...new Set(sites.map((s) => s.siteId))];
    if (siteIds.length) {
      const n = await this.db.site.count({ where: { id: { in: siteIds } } });
      if (n !== siteIds.length) throw new BadRequestException('Mục tiêu không tồn tại');
      if (!admin && siteIds.some((s) => !a.scope.siteIds.has(s)))
        throw new ForbiddenException('Mục tiêu nằm ngoài phạm vi của bạn');
    }
    for (const s of sites) {
      if (s.toDate && s.toDate < s.fromDate)
        throw new BadRequestException('Ngày kết thúc trước ngày bắt đầu');
    }
    if (enforceSiteRole && sites.length && !roles.some((r) => SITE_ROLES.has(r.roleCode)))
      throw new BadRequestException('Chỉ vai trò cán bộ/chỉ huy mới được giao mục tiêu');
    return roleId;
  }

  private async checkEmployee(a: AuthContext, employeeId: string, exceptUserId?: string) {
    if (!this.isAdmin(a))
      found(
        await this.db.employee.findFirst({ where: { AND: [{ id: employeeId }, employeeWhere(a.scope)] } }),
        'Không tìm thấy nhân viên',
      );
    else found(await this.db.employee.findUnique({ where: { id: employeeId } }), 'Không tìm thấy nhân viên');
    const used = await this.db.user.findFirst({
      where: { employeeId, ...(exceptUserId ? { id: { not: exceptUserId } } : {}) },
    });
    if (used) throw new ConflictException('Nhân viên này đã có tài khoản');
  }

  /** Người không phải quản trị không sửa tài khoản đang giữ vai trò cao hơn mức được ủy quyền. */
  private assertManageable(a: AuthContext, target: { id: string; roles: { role: { code: string } }[] }) {
    if (this.isAdmin(a)) return;
    if (target.id === a.user.id)
      throw new ForbiddenException('Không tự thay đổi tài khoản của chính mình tại đây');
    if (target.roles.some((r) => !(DELEGABLE_ROLES as readonly string[]).includes(r.role.code)))
      throw new ForbiddenException('Không đủ quyền quản lý tài khoản này');
  }

  async create(a: AuthContext, input: CreateUser, ip?: string) {
    const username = input.username.trim().toLowerCase();
    if (!this.isAdmin(a) && input.roles.length === 0)
      throw new BadRequestException('Cần gán ít nhất một vai trò');
    const roleId = await this.checkGrants(a, input.roles, input.sites ?? []);
    if (input.employeeId) await this.checkEmployee(a, input.employeeId);
    const generated = input.password ? null : generatePassword();
    const passwordHash = await hashPassword(input.password ?? (generated as string));
    const user = await uniq(
      this.db.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            username,
            fullName: input.fullName.trim(),
            phone: input.phone ?? null,
            employeeId: input.employeeId ?? null,
            passwordHash,
            mustChangePassword: true,
          },
        });
        const seen = new Set<string>();
        for (const g of input.roles) {
          const k = `${g.roleCode}|${g.orgUnitId}`;
          if (seen.has(k)) continue;
          seen.add(k);
          await tx.userRole.create({
            data: { userId: u.id, roleId: roleId.get(g.roleCode) as string, orgUnitId: g.orgUnitId },
          });
        }
        for (const s of input.sites ?? [])
          await tx.userSite.create({
            data: {
              userId: u.id,
              siteId: s.siteId,
              fromDate: toDate(s.fromDate),
              toDate: s.toDate ? toDate(s.toDate) : null,
            },
          });
        return u;
      }),
      'Tên đăng nhập hoặc nhân viên đã có tài khoản',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'user.create',
      entity: 'user',
      entityId: user.id,
      ip,
      after: { username, roles: input.roles, sites: input.sites ?? [], employeeId: input.employeeId ?? null },
    });
    return { ...(await this.get(a, user.id)), ...(generated ? { temporaryPassword: generated } : {}) };
  }

  async update(a: AuthContext, id: string, input: UpdateUser, ip?: string) {
    const target = await this.load(a, id);
    this.assertManageable(a, target);
    const admin = this.isAdmin(a);
    if (input.employeeId) await this.checkEmployee(a, input.employeeId, id);

    const before = this.view(target);
    let roleId = new Map<string, string>();
    const inScopeRole = (r: { orgUnitId: string }) => admin || a.scope.unitIds.has(r.orgUnitId);
    const inScopeSite = (s: { siteId: string }) => admin || a.scope.siteIds.has(s.siteId);
    if (input.roles || input.sites) {
      // Chỉ kiểm tra phần mới gửi; phần ngoài phạm vi của người sửa được giữ nguyên.
      // Vai trò cán bộ/chỉ huy kiểm theo bộ vai trò cuối cùng bên dưới (kể cả vai trò đã có, không gửi kèm).
      roleId = await this.checkGrants(a, input.roles ?? [], input.sites ?? [], false);
      const finalRoles = input.roles
        ? [...input.roles, ...before.roles.filter((r) => !inScopeRole(r))]
        : before.roles;
      const finalSites = input.sites
        ? [...input.sites, ...before.sites.filter((s) => !inScopeSite(s))]
        : before.sites;
      if (!admin && finalRoles.length === 0) throw new BadRequestException('Cần giữ ít nhất một vai trò');
      if (finalSites.length && !finalRoles.some((r) => SITE_ROLES.has(r.roleCode)))
        throw new BadRequestException('Chỉ vai trò cán bộ/chỉ huy mới được giao mục tiêu');
    }
    if (input.roles && admin && target.id === a.user.id && !input.roles.some((r) => r.roleCode === 'admin'))
      throw new ForbiddenException('Không tự gỡ vai trò quản trị của chính mình');

    await this.db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          ...(input.fullName !== undefined ? { fullName: input.fullName.trim() } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.employeeId !== undefined ? { employeeId: input.employeeId } : {}),
        },
      });
      if (input.roles) {
        const keep = target.roles.filter((r) => !inScopeRole(r));
        const del = target.roles.filter((r) => inScopeRole(r));
        for (const r of del)
          await tx.userRole.delete({
            where: { userId_roleId_orgUnitId: { userId: id, roleId: r.roleId, orgUnitId: r.orgUnitId } },
          });
        const seen = new Set(keep.map((r) => `${r.role.code}|${r.orgUnitId}`));
        for (const g of input.roles) {
          const k = `${g.roleCode}|${g.orgUnitId}`;
          if (seen.has(k)) continue;
          seen.add(k);
          await tx.userRole.create({
            data: { userId: id, roleId: roleId.get(g.roleCode) as string, orgUnitId: g.orgUnitId },
          });
        }
      }
      if (input.sites) {
        await tx.userSite.deleteMany({
          where: { userId: id, siteId: { in: target.sites.filter(inScopeSite).map((s) => s.siteId) } },
        });
        for (const s of input.sites)
          await tx.userSite.create({
            data: {
              userId: id,
              siteId: s.siteId,
              fromDate: toDate(s.fromDate),
              toDate: s.toDate ? toDate(s.toDate) : null,
            },
          });
      }
    });
    await this.ctx.invalidate(id);
    const after = await this.get(a, id).catch(() => null);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'user.update',
      entity: 'user',
      entityId: id,
      ip,
      before: {
        fullName: before.fullName,
        phone: before.phone,
        employeeId: before.employeeId,
        roles: before.roles,
        sites: before.sites,
      },
      after: after
        ? {
            fullName: after.fullName,
            phone: after.phone,
            employeeId: after.employeeId,
            roles: after.roles,
            sites: after.sites,
          }
        : null,
    });
    return after ?? { id, detached: true }; // vai trò ngoài phạm vi: người sửa không còn thấy tài khoản
  }

  private async endSessions(userId: string) {
    for (const sid of await this.db.session
      .findMany({ where: { userId }, select: { id: true } })
      .then((r) => r.map((s) => s.id)))
      await this.revoked.revoke(sid, this.cfg.accessTtlSec);
    await this.db.session.deleteMany({ where: { userId } });
    await this.ctx.invalidate(userId);
  }

  /**
   * Xóa tài khoản (chỉ quản trị). Không xóa dòng khỏi CSDL: nhật ký, lượt chấm, đơn từ còn trỏ tới người thao tác.
   * Tài khoản được ẩn, gỡ mọi quyền và phiên, trả lại tên đăng nhập và nhân viên liên kết để tạo tài khoản mới.
   */
  async remove(a: AuthContext, id: string, ip?: string) {
    if (!this.isAdmin(a)) throw new ForbiddenException('Chỉ quản trị hệ thống được xóa tài khoản');
    const target = await this.load(a, id);
    if (target.id === a.user.id) throw new ForbiddenException('Không tự xóa tài khoản của chính mình');
    const before = this.view(target);
    // Chặn đăng nhập trước, để không phiên nào được tạo trong lúc đang xóa.
    await this.db.user.update({ where: { id }, data: { status: 'deleted' } });
    await this.endSessions(id);
    const now = this.clock.now();
    await this.db.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.userSite.deleteMany({ where: { userId: id } });
      // Thu hồi thay vì xóa: lượt chấm công còn trỏ tới thiết bị.
      await tx.device.updateMany({ where: { userId: id }, data: { status: 'revoked', pushToken: null } });
      await tx.pushSubscription.deleteMany({ where: { userId: id } });
      await tx.notification.deleteMany({ where: { userId: id } });
      await tx.delegation.updateMany({
        where: { OR: [{ fromUserId: id }, { toUserId: id }], toAt: { gt: now } },
        data: { toAt: now },
      });
      await tx.contract.updateMany({ where: { ownerUserId: id }, data: { ownerUserId: null } });
      await tx.user.update({ where: { id }, data: { username: `deleted:${id}`, employeeId: null } });
    });
    await this.throttle.clear(target.username);
    await this.ctx.invalidate(id);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'user.delete',
      entity: 'user',
      entityId: id,
      ip,
      before: {
        username: before.username,
        fullName: before.fullName,
        phone: before.phone,
        employeeId: before.employeeId,
        roles: before.roles,
        sites: before.sites,
      },
    });
    return { id, username: target.username };
  }

  async lock(a: AuthContext, id: string, ip?: string) {
    const target = await this.load(a, id);
    if (target.id === a.user.id) throw new ForbiddenException('Không tự khóa tài khoản của chính mình');
    this.assertManageable(a, target);
    if (target.status === 'locked') throw new ConflictException('Tài khoản đã bị khóa');
    await this.db.user.update({ where: { id }, data: { status: 'locked' } });
    await this.endSessions(id);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'user.lock',
      entity: 'user',
      entityId: id,
      ip,
    });
    return this.get(a, id);
  }

  async unlock(a: AuthContext, id: string, ip?: string) {
    const target = await this.load(a, id);
    this.assertManageable(a, target);
    if (target.status === 'active') throw new ConflictException('Tài khoản đang hoạt động');
    await this.db.user.update({ where: { id }, data: { status: 'active', failedLogins: 0 } });
    await this.throttle.clear(target.username);
    await this.ctx.invalidate(id);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'user.unlock',
      entity: 'user',
      entityId: id,
      ip,
    });
    return this.get(a, id);
  }

  /** Đặt lại mật khẩu: sinh mật khẩu tạm (hoặc dùng mật khẩu do quản trị nhập), đăng xuất mọi phiên. Mật khẩu chỉ trả một lần. */
  async resetPassword(a: AuthContext, id: string, password: string | undefined, ip?: string) {
    const target = await this.load(a, id);
    if (target.id === a.user.id)
      throw new ForbiddenException('Dùng đổi mật khẩu để đổi mật khẩu của chính mình');
    this.assertManageable(a, target);
    const pw = password ?? generatePassword();
    await this.db.user.update({
      where: { id },
      data: { passwordHash: await hashPassword(pw), failedLogins: 0, mustChangePassword: true },
    });
    await this.throttle.clear(target.username);
    await this.endSessions(id);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'user.reset_password',
      entity: 'user',
      entityId: id,
      ip,
    });
    return { id, username: target.username, temporaryPassword: pw };
  }
}
