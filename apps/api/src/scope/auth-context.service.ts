import { Inject, Injectable } from '@nestjs/common';
import { resolveScope, type Scope } from '@bvsv/shared';
import { ACCESS_REPO, type AccessRepo } from '../auth/access.repo.js';
import { KV, type Kv } from '../common/kv.js';

export interface AuthContext {
  user: { id: string; username: string; fullName: string };
  permissions: readonly string[];
  /** true: chỉ được gọi các route cho phép khi chưa đổi mật khẩu. */
  mustChangePassword: boolean;
  scope: Scope;
  /** Phiên của access token đang dùng. */
  sessionId: string;
}

interface Cached {
  user: AuthContext['user'];
  permissions: string[];
  mustChangePassword?: boolean;
  scope: { userId: string; at: string; unitIds: string[]; siteIds: string[] };
}

/** Cache ngữ cảnh trong Redis (ADR 0001: 5 phút). Đổi quyền/khóa tài khoản phải gọi invalidate(userId). */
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
      sessionId,
      scope: {
        userId: c.scope.userId,
        at: new Date(c.scope.at),
        unitIds: new Set(c.scope.unitIds),
        siteIds: new Set(c.scope.siteIds),
      },
    };
  }

  async load(userId: string, sessionId: string, now = new Date()): Promise<AuthContext | null> {
    const epoch = await this.epoch();
    const key = `ctx:${epoch}:${userId}`;
    const raw = await this.kv.get(key);
    if (raw) return AuthContextService.revive(JSON.parse(raw) as Cached, sessionId);
    const user = await this.repo.findUserById(userId);
    if (!user || user.status !== 'active') return null;
    const [permissions, input] = await Promise.all([
      this.repo.permissionsOf(userId),
      this.repo.scopeInputOf(userId, now),
    ]);
    const scope = resolveScope(input, now);
    const cached: Cached = {
      user: { id: user.id, username: user.username, fullName: user.fullName },
      permissions,
      mustChangePassword: user.mustChangePassword,
      scope: { userId, at: now.toISOString(), unitIds: [...scope.unitIds], siteIds: [...scope.siteIds] },
    };
    await this.kv.set(key, JSON.stringify(cached), CONTEXT_TTL_SEC);
    return AuthContextService.revive(cached, sessionId);
  }

  private async epoch(): Promise<string> {
    return (await this.kv.get('scope:epoch')) ?? '0';
  }

  /** Một người dùng: gọi khi đổi quyền/khóa tài khoản. */
  async invalidate(userId: string): Promise<void> {
    await this.kv.del(`ctx:${await this.epoch()}:${userId}`);
  }

  /** Mọi người dùng: gọi khi cấu trúc thay đổi (thêm/đổi mục tiêu, đơn vị, giao mục tiêu, ủy quyền). */
  async invalidateAll(): Promise<void> {
    await this.kv.incr('scope:epoch', 10 * 365 * 24 * 3600);
  }
}
