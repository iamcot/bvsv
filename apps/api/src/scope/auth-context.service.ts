import { Inject, Injectable } from '@nestjs/common';
import { ROLE_SCOPE_LEVEL, homeUnitOf, narrowScope, resolveScope, type Scope } from '@bvsv/shared';
import { ACCESS_REPO, type AccessRepo } from '../auth/access.repo.js';
import { KV, type Kv } from '../common/kv.js';

export interface AuthContext {
  user: { id: string; username: string; fullName: string };
  permissions: readonly string[];
  /** true: chỉ được gọi các route cho phép khi chưa đổi mật khẩu. */
  mustChangePassword: boolean;
  scope: Scope;
  /**
   * Đơn vị lọc sẵn mặc định (miền/chi nhánh của vai trò cấp đơn vị); null = không lọc (admin toàn hệ thống,
   * tài khoản cấp mục tiêu). Chỉ để giao diện chọn "phạm vi làm việc", không ảnh hưởng quyền.
   */
  homeUnitId?: string | null;
  /** Đơn vị đang thu hẹp scope theo `?workUnit=` (chỉ GET); undefined = scope đầy đủ. */
  workUnitId?: string;
  /** Phiên của access token đang dùng. */
  sessionId: string;
}

interface Cached {
  user: AuthContext['user'];
  permissions: string[];
  mustChangePassword?: boolean;
  homeUnitId?: string | null;
  scope: { userId: string; at: string; unitIds: string[]; siteIds: string[] };
}

/**
 * Cache ngữ cảnh trong Redis (ADR 0001: 5 phút), CHỈ cho tài khoản cấp mục tiêu (cán bộ nghiệp vụ, chỉ huy
 * mục tiêu: hàng trăm người, gọi API liên tục khi chấm công). Tài khoản cấp đơn vị (admin, lãnh đạo, hành chính,
 * kế toán) ít người và cần thấy ngay chi nhánh/mục tiêu/nhân sự vừa tạo, nên luôn tính lại từ DB.
 * Đổi quyền/khóa tài khoản phải gọi invalidate(userId); đổi cấu trúc gọi invalidateAll().
 */
export const CONTEXT_TTL_SEC = 300;

@Injectable()
export class AuthContextService {
  constructor(
    @Inject(ACCESS_REPO) private readonly repo: AccessRepo,
    @Inject(KV) private readonly kv: Kv,
  ) {}

  private static revive(c: Cached, sessionId: string): AuthContext {
    return {
      user: c.user,
      permissions: c.permissions,
      mustChangePassword: c.mustChangePassword ?? false,
      homeUnitId: c.homeUnitId ?? null,
      sessionId,
      scope: {
        userId: c.scope.userId,
        at: new Date(c.scope.at),
        unitIds: new Set(c.scope.unitIds),
        siteIds: new Set(c.scope.siteIds),
      },
    };
  }

  /**
   * `workUnitId`: "phạm vi làm việc" người dùng chọn trên web (miền/chi nhánh). Chỉ áp cho tài khoản văn phòng
   * (không cache), scope là giao với scope đầy đủ nên không bao giờ mở rộng quyền.
   */
  async load(
    userId: string,
    sessionId: string,
    now = new Date(),
    workUnitId?: string,
  ): Promise<AuthContext | null> {
    const epoch = await this.epoch();
    const key = `ctx:${epoch}:${userId}`;
    const raw = await this.kv.get(key);
    if (raw) return AuthContextService.revive(JSON.parse(raw) as Cached, sessionId);
    // Phiên bản trước khi đọc DB: nếu có invalidate trong lúc đang tính thì kết quả đã cũ, không được ghi vào cache.
    const version = await this.version(userId);
    const user = await this.repo.findUserById(userId);
    if (!user || user.status !== 'active') return null;
    const [permissions, input] = await Promise.all([
      this.repo.permissionsOf(userId),
      this.repo.scopeInputOf(userId, now),
    ]);
    const scope = resolveScope(input, now);
    const office = AuthContextService.isOfficeUser(permissions, input.own.roles);
    const cached: Cached = {
      user: { id: user.id, username: user.username, fullName: user.fullName },
      permissions,
      mustChangePassword: user.mustChangePassword,
      homeUnitId: office ? homeUnitOf(input.units, input.own.roles) : null,
      scope: { userId, at: now.toISOString(), unitIds: [...scope.unitIds], siteIds: [...scope.siteIds] },
    };
    if (!office && (await this.version(userId)) === version && (await this.epoch()) === epoch)
      await this.kv.set(key, JSON.stringify(cached), CONTEXT_TTL_SEC);
    const ctx = AuthContextService.revive(cached, sessionId);
    if (office && workUnitId) {
      ctx.scope = narrowScope(ctx.scope, input.units, input.sites, workUnitId);
      ctx.workUnitId = workUnitId;
    }
    return ctx;
  }

  /** Có quyền toàn hệ thống hoặc vai trò cấp đơn vị (kể cả khi đồng thời có vai trò cấp mục tiêu). */
  static isOfficeUser(permissions: readonly string[], roles: readonly { roleCode: string }[]): boolean {
    return permissions.includes('*') || roles.some((r) => ROLE_SCOPE_LEVEL[r.roleCode] === 'unit');
  }

  private async epoch(): Promise<string> {
    return (await this.kv.get('scope:epoch')) ?? '0';
  }

  private async version(userId: string): Promise<string> {
    return (await this.kv.get(`scope:ver:${userId}`)) ?? '0';
  }

  /** Một người dùng: gọi khi đổi quyền/khóa tài khoản. */
  async invalidate(userId: string): Promise<void> {
    await this.kv.incr(`scope:ver:${userId}`, CONTEXT_TTL_SEC * 4);
    await this.kv.del(`ctx:${await this.epoch()}:${userId}`);
  }

  /** Mọi người dùng: gọi khi cấu trúc thay đổi (thêm/đổi mục tiêu, đơn vị, giao mục tiêu, ủy quyền). */
  async invalidateAll(): Promise<void> {
    await this.kv.incr('scope:epoch', 10 * 365 * 24 * 3600);
  }
}
