import type { ScopeInput } from '@bvsv/shared';
import { describe, expect, it } from 'vitest';
import type { AccessRepo } from '../auth/access.repo.js';
import { MemoryKv } from '../common/kv.js';
import { AuthContextService } from './auth-context.service.js';

/** Repo giả: chỉ những hàm AuthContextService gọi; đếm số lần đọc phạm vi để biết có dùng cache không. */
function fakeRepo(roleCode: string, permissions: string[]) {
  const units: { id: string; parentId: string | null }[] = [{ id: 'root', parentId: null }];
  const calls = { scope: 0 };
  const repo = {
    findUserById: async (id: string) => ({
      id,
      username: id,
      fullName: id,
      passwordHash: '',
      status: 'active' as const,
      mustChangePassword: false,
    }),
    permissionsOf: async () => permissions,
    scopeInputOf: async (userId: string): Promise<ScopeInput> => {
      calls.scope++;
      return {
        userId,
        units: [...units],
        sites: [],
        own: { roles: [{ roleCode, orgUnitId: 'root' }], userSites: [] },
        delegations: [],
      };
    },
  } as unknown as AccessRepo;
  return { repo, units, calls };
}

describe('AuthContextService cache', () => {
  it('always recomputes scope for unit-level (office) users, so new branches show at once', async () => {
    const { repo, units, calls } = fakeRepo('admin', ['*']);
    const svc = new AuthContextService(repo, new MemoryKv());
    expect((await svc.load('u1', 's1'))!.scope.unitIds.has('cn9')).toBe(false);
    units.push({ id: 'cn9', parentId: 'root' });
    expect((await svc.load('u1', 's1'))!.scope.unitIds.has('cn9')).toBe(true);
    expect(calls.scope).toBe(2);
  });

  it('caches site-level users (field officers) until invalidated', async () => {
    const { repo, calls } = fakeRepo('field_officer', ['attendance.write']);
    const svc = new AuthContextService(repo, new MemoryKv());
    await svc.load('u2', 's1');
    await svc.load('u2', 's1');
    expect(calls.scope).toBe(1);
    await svc.invalidateAll();
    await svc.load('u2', 's1');
    expect(calls.scope).toBe(2);
  });

  it('narrows an office user to the picked work unit, never a site-level user', async () => {
    const { repo, units } = fakeRepo('admin', ['*']);
    units.push({ id: 'cn1', parentId: 'root' }, { id: 'cn2', parentId: 'root' });
    const svc = new AuthContextService(repo, new MemoryKv());
    const full = (await svc.load('u1', 's1'))!;
    expect(full.homeUnitId).toBeNull();
    expect(full.scope.unitIds.size).toBe(3);
    const narrowed = (await svc.load('u1', 's1', new Date(), 'cn1'))!;
    expect([...narrowed.scope.unitIds]).toEqual(['cn1']);
    expect(narrowed.workUnitId).toBe('cn1');

    const field = fakeRepo('field_officer', ['attendance.write']);
    const fsvc = new AuthContextService(field.repo, new MemoryKv());
    expect((await fsvc.load('u2', 's1', new Date(), 'cn1'))!.workUnitId).toBeUndefined();
  });

  it('does not cache a scope computed while the user was invalidated (stale race)', async () => {
    const { repo } = fakeRepo('field_officer', ['attendance.write']);
    const slow = repo as unknown as { scopeInputOf: (u: string, at: Date) => Promise<ScopeInput> };
    const orig = slow.scopeInputOf.bind(repo);
    const svc = new AuthContextService(repo, new MemoryKv());
    let first = true;
    slow.scopeInputOf = async (u, at) => {
      const out = await orig(u, at);
      if (first) {
        first = false;
        await svc.invalidate(u); // gán mục tiêu xong ngay giữa lúc request cũ đang đọc DB
      }
      return out;
    };
    await svc.load('u3', 's1');
    let reads = 0;
    const counted = slow.scopeInputOf;
    slow.scopeInputOf = async (u, at) => (reads++, counted(u, at));
    await svc.load('u3', 's1');
    expect(reads).toBe(1);
  });
});
