import { hashPassword } from '@bvsv/db';
import type { Grants, ScopeInput } from '@bvsv/shared';
import type { AccessRepo, UserRecord } from '../auth/access.repo.js';
import type { AuditRepo } from '../audit/audit.repo.js';
import type { AuditFields, StoredAudit } from '../audit/chain.js';

// Công ty → MB (CN1, CN2), MN (CN3); mục tiêu s1,s2 ở CN1, s3 ở CN2, s4 ở CN3.
export const UNITS = [
  { id: 'co', parentId: null },
  { id: 'mb', parentId: 'co' },
  { id: 'mn', parentId: 'co' },
  { id: 'cn1', parentId: 'mb' },
  { id: 'cn2', parentId: 'mb' },
  { id: 'cn3', parentId: 'mn' },
];
export const SITES = [
  { id: 's1', orgUnitId: 'cn1' },
  { id: 's2', orgUnitId: 'cn1' },
  { id: 's3', orgUnitId: 'cn2' },
  { id: 's4', orgUnitId: 'cn3' },
];

export const PASSWORD = 'matkhau-thu-nghiem';

interface MemUser extends UserRecord {
  grants: Grants;
  permissions: string[];
}

export class MemoryAccessRepo implements AccessRepo {
  users = new Map<string, MemUser>();
  sessions = new Map<string, { id: string; userId: string; deviceId: string | null; expiresAt: Date }>();
  failures = new Map<string, number>();

  async addUser(
    id: string,
    grants: Grants,
    permissions: string[],
    status: 'active' | 'locked' = 'active',
  ): Promise<void> {
    this.users.set(id, {
      id,
      username: id,
      fullName: `User ${id}`,
      passwordHash: await hashPassword(PASSWORD),
      status,
      mustChangePassword: false,
      grants,
      permissions,
    });
  }
  async findUserByUsername(username: string) {
    return this.users.get(username) ?? null;
  }
  async findUserById(id: string) {
    return this.users.get(id) ?? null;
  }
  async recordLoginFailure(userId: string) {
    this.failures.set(userId, (this.failures.get(userId) ?? 0) + 1);
  }
  async recordLoginSuccess(userId: string) {
    this.failures.delete(userId);
  }
  async setPasswordHash(userId: string, hash: string, mustChange = false) {
    const u = this.users.get(userId);
    if (u) {
      u.passwordHash = hash;
      u.mustChangePassword = mustChange;
    }
  }
  async deviceUsable() {
    return true;
  }
  async createSession(s: { id: string; userId: string; deviceId: string | null; expiresAt: Date }) {
    this.sessions.set(s.id, s);
  }
  async findSession(id: string) {
    return this.sessions.get(id) ?? null;
  }
  async deleteSession(id: string) {
    return this.sessions.delete(id);
  }
  async deleteUserSessions(userId: string, exceptId?: string) {
    const gone = [...this.sessions.values()]
      .filter((s) => s.userId === userId && s.id !== exceptId)
      .map((s) => s.id);
    gone.forEach((id) => this.sessions.delete(id));
    return gone;
  }
  async permissionsOf(userId: string) {
    return this.users.get(userId)?.permissions ?? [];
  }
  async scopeInputOf(userId: string): Promise<ScopeInput> {
    return {
      userId,
      units: UNITS,
      sites: SITES,
      own: this.users.get(userId)?.grants ?? { roles: [], userSites: [] },
      delegations: [],
    };
  }
}

export class MemoryAuditRepo implements AuditRepo {
  rows: StoredAudit[] = [];
  async append(build: (prev: string) => { fields: AuditFields; hash: string }) {
    const prev = this.rows.at(-1)?.hash ?? '0'.repeat(64);
    const { fields, hash } = build(prev);
    this.rows.push({ ...fields, id: BigInt(this.rows.length + 1), prevHash: prev, hash });
  }
  async *readAll() {
    yield* this.rows;
  }
  access: unknown[] = [];
  async logAccess(e: unknown) {
    this.access.push(e);
  }
}
