import { Inject, Injectable } from '@nestjs/common';
import { resolveScope, type Scope } from '@bvsv/shared';
import { ACCESS_REPO, type AccessRepo } from '../auth/access.repo.js';

export interface AuthContext {
  user: { id: string; username: string; fullName: string };
  permissions: readonly string[];
  scope: Scope;
  /** Phiên của access token đang dùng. */
  sessionId: string;
}

const TTL_MS = 60_000;

/** Nạp người dùng + quyền + phạm vi; cache ngắn trong bộ nhớ (ADR: 5 phút Redis, ở đây 60 giây để khóa/đổi quyền có hiệu lực nhanh). */
@Injectable()
export class AuthContextService {
  private readonly cache = new Map<string, { at: number; ctx: Omit<AuthContext, 'sessionId'> }>();
  constructor(@Inject(ACCESS_REPO) private readonly repo: AccessRepo) {}

  async load(userId: string, sessionId: string, now = new Date()): Promise<AuthContext | null> {
    const hit = this.cache.get(userId);
    if (hit && now.getTime() - hit.at < TTL_MS) return { ...hit.ctx, sessionId };
    const user = await this.repo.findUserById(userId);
    if (!user || user.status !== 'active') {
      this.cache.delete(userId);
      return null;
    }
    const [permissions, input] = await Promise.all([
      this.repo.permissionsOf(userId),
      this.repo.scopeInputOf(userId, now),
    ]);
    const ctx = {
      user: { id: user.id, username: user.username, fullName: user.fullName },
      permissions,
      scope: resolveScope(input, now),
    };
    this.cache.set(userId, { at: now.getTime(), ctx });
    return { ...ctx, sessionId };
  }

  invalidate(userId: string): void {
    this.cache.delete(userId);
  }
}
