import { resolveScope } from '@bvsv/shared';
import { describe, expect, it } from 'vitest';
import { UNITS, SITES } from '../test-support/memory-repos.js';
import { employeeWhere, siteWhere } from './scope-where.js';

describe('scope where builders', () => {
  const scope = resolveScope(
    {
      userId: 'u',
      units: UNITS,
      sites: SITES,
      own: { roles: [{ roleCode: 'hr_branch', orgUnitId: 'cn1' }], userSites: [] },
      delegations: [],
    },
    new Date('2026-12-10T03:00:00Z'),
  );
  it('siteWhere lists only in-scope sites', () =>
    expect(siteWhere(scope).id.in.sort()).toEqual(['s1', 's2']));
  it('an out-of-scope user gets an empty IN list (matches nothing)', () => {
    const none = resolveScope(
      { userId: 'u', units: UNITS, sites: SITES, own: { roles: [], userSites: [] }, delegations: [] },
      new Date(),
    );
    expect(siteWhere(none).id.in).toEqual([]);
    expect(employeeWhere(none).OR[0]).toEqual({ orgUnitId: { in: [] } });
  });
  it('employeeWhere covers unit, assignment and active dispatch', () => {
    const w = employeeWhere(scope);
    expect(w.OR).toHaveLength(3);
    expect(w.OR[2]).toMatchObject({ dispatches: { some: { status: 'active' } } });
  });
});
