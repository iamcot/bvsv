import { describe, expect, it } from 'vitest';
import {
  employeeInScope,
  hasPermission,
  homeUnitOf,
  narrowScope,
  resolveScope,
  siteInScope,
  type ScopeInput,
} from './scope.js';

// Công ty → MB, MN → CN1, CN2 (MB); CN3 (MN)
const units = [
  { id: 'co', parentId: null },
  { id: 'mb', parentId: 'co' },
  { id: 'mn', parentId: 'co' },
  { id: 'cn1', parentId: 'mb' },
  { id: 'cn2', parentId: 'mb' },
  { id: 'cn3', parentId: 'mn' },
];
const sites = [
  { id: 's1', orgUnitId: 'cn1' },
  { id: 's2', orgUnitId: 'cn1' },
  { id: 's3', orgUnitId: 'cn2' },
  { id: 's4', orgUnitId: 'cn3' },
];
const T = new Date('2026-12-10T03:00:00Z');
const base = (over: Partial<ScopeInput>): ScopeInput => ({
  userId: 'u',
  units,
  sites,
  own: { roles: [], userSites: [] },
  delegations: [],
  ...over,
});
const ids = (s: ReadonlySet<string>) => [...s].sort();

describe('resolveScope', () => {
  it('leadership at company sees everything', () => {
    const s = resolveScope(
      base({ own: { roles: [{ roleCode: 'leadership', orgUnitId: 'co' }], userSites: [] } }),
      T,
    );
    expect(ids(s.siteIds)).toEqual(['s1', 's2', 's3', 's4']);
    expect(s.unitIds.size).toBe(6);
  });
  it('region role sees only its region subtree', () => {
    const s = resolveScope(
      base({ own: { roles: [{ roleCode: 'hr_head', orgUnitId: 'mb' }], userSites: [] } }),
      T,
    );
    expect(ids(s.siteIds)).toEqual(['s1', 's2', 's3']);
    expect(s.unitIds.has('mn')).toBe(false);
  });
  it('branch HR sees only own branch', () => {
    const s = resolveScope(
      base({ own: { roles: [{ roleCode: 'hr_branch', orgUnitId: 'cn1' }], userSites: [] } }),
      T,
    );
    expect(ids(s.siteIds)).toEqual(['s1', 's2']);
  });
  it('field officer: branch membership alone grants no sites, only assigned ones', () => {
    const s = resolveScope(
      base({
        own: {
          roles: [{ roleCode: 'field_officer', orgUnitId: 'cn1' }],
          userSites: [{ siteId: 's2', fromDate: '2026-12-01', toDate: null }],
        },
      }),
      T,
    );
    expect(ids(s.siteIds)).toEqual(['s2']);
    expect(s.unitIds.size).toBe(0);
    expect(siteInScope(s, 's1')).toBe(false);
  });
  it('assigned site respects from/to dates (VN work date)', () => {
    const mk = (fromDate: string, toDate: string | null) =>
      resolveScope(base({ own: { roles: [], userSites: [{ siteId: 's3', fromDate, toDate }] } }), T);
    expect(mk('2026-12-11', null).siteIds.size).toBe(0);
    expect(mk('2026-12-01', '2026-12-09').siteIds.size).toBe(0);
    expect(mk('2026-12-01', '2026-12-10').siteIds.size).toBe(1);
    // 20:00 UTC ngày 9 đã là ngày 10 giờ VN
    const late = resolveScope(
      base({ own: { roles: [], userSites: [{ siteId: 's3', fromDate: '2026-12-10', toDate: null }] } }),
      new Date('2026-12-09T20:00:00Z'),
    );
    expect(late.siteIds.size).toBe(1);
  });
  it('delegation grants the delegator scope only inside its window', () => {
    const delegator = { roles: [], userSites: [{ siteId: 's4', fromDate: '2026-01-01', toDate: null }] };
    const mk = (at: Date) =>
      resolveScope(
        base({
          own: { roles: [{ roleCode: 'field_officer', orgUnitId: 'cn1' }], userSites: [] },
          delegations: [
            {
              fromAt: new Date('2026-12-10T00:00:00Z'),
              toAt: new Date('2026-12-11T00:00:00Z'),
              grants: delegator,
            },
          ],
        }),
        at,
      );
    expect(ids(mk(T).siteIds)).toEqual(['s4']);
    expect(mk(new Date('2026-12-11T00:00:00Z')).siteIds.size).toBe(0);
    expect(mk(new Date('2026-12-09T23:59:00Z')).siteIds.size).toBe(0);
  });
  it('delegation is not transitive and does not add own roles', () => {
    const s = resolveScope(
      base({
        delegations: [
          {
            fromAt: new Date('2026-12-01T00:00:00Z'),
            toAt: new Date('2026-12-30T00:00:00Z'),
            grants: { roles: [{ roleCode: 'hr_branch', orgUnitId: 'cn2' }], userSites: [] },
          },
        ],
      }),
      T,
    );
    expect(ids(s.siteIds)).toEqual(['s3']);
  });
  it('user without roles or sites sees nothing', () => {
    const s = resolveScope(base({}), T);
    expect(s.siteIds.size + s.unitIds.size).toBe(0);
  });
  it('unknown role code and unknown site grant are ignored', () => {
    const s = resolveScope(
      base({
        own: {
          roles: [{ roleCode: 'nope', orgUnitId: 'co' }],
          userSites: [{ siteId: 'ghost', fromDate: '2026-01-01', toDate: null }],
        },
      }),
      T,
    );
    expect(s.siteIds.size).toBe(0);
  });
});

describe('employeeInScope', () => {
  const officer = resolveScope(
    base({ own: { roles: [], userSites: [{ siteId: 's1', fromDate: '2026-01-01', toDate: null }] } }),
    T,
  );
  const hr = resolveScope(
    base({ own: { roles: [{ roleCode: 'hr_branch', orgUnitId: 'cn1' }], userSites: [] } }),
    T,
  );
  it('assigned to my site', () =>
    expect(
      employeeInScope(officer, { orgUnitId: 'cn2', assignedSiteIds: ['s1'], dispatchedToSiteIds: [] }),
    ).toBe(true));
  it('dispatched to my site', () =>
    expect(
      employeeInScope(officer, { orgUnitId: 'cn2', assignedSiteIds: ['s3'], dispatchedToSiteIds: ['s1'] }),
    ).toBe(true));
  it('other branch employee is hidden', () =>
    expect(
      employeeInScope(officer, { orgUnitId: 'cn2', assignedSiteIds: ['s3'], dispatchedToSiteIds: [] }),
    ).toBe(false));
  it('HR sees unassigned employee of own branch, not of another', () => {
    expect(employeeInScope(hr, { orgUnitId: 'cn1', assignedSiteIds: [], dispatchedToSiteIds: [] })).toBe(
      true,
    );
    expect(employeeInScope(hr, { orgUnitId: 'cn3', assignedSiteIds: [], dispatchedToSiteIds: [] })).toBe(
      false,
    );
  });
});

describe('hasPermission', () => {
  it('wildcard and exact', () => {
    expect(hasPermission(['*'], 'x.y')).toBe(true);
    expect(hasPermission(['x.y'], 'x.y')).toBe(true);
    expect(hasPermission(['x.z'], 'x.y')).toBe(false);
  });
});

describe('narrowScope (phạm vi làm việc)', () => {
  const full = resolveScope(
    base({
      own: {
        roles: [{ roleCode: 'admin', orgUnitId: 'co' }],
        userSites: [],
      },
    }),
    T,
  );
  it('narrows a company-wide scope to one branch', () => {
    const s = narrowScope(full, units, sites, 'cn1');
    expect(ids(s.siteIds)).toEqual(['s1', 's2']);
    expect(ids(s.unitIds)).toEqual(['cn1']);
  });
  it('narrows to a region subtree', () => {
    const s = narrowScope(full, units, sites, 'mb');
    expect(ids(s.siteIds)).toEqual(['s1', 's2', 's3']);
    expect(ids(s.unitIds)).toEqual(['cn1', 'cn2', 'mb']);
  });
  it('never widens: a branch user picking another region gets nothing', () => {
    const cn1 = resolveScope(
      base({ own: { roles: [{ roleCode: 'hr_branch', orgUnitId: 'cn1' }], userSites: [] } }),
      T,
    );
    const s = narrowScope(cn1, units, sites, 'mn');
    expect(s.siteIds.size).toBe(0);
    expect(s.unitIds.size).toBe(0);
  });
  it('keeps site grants that fall inside the picked unit', () => {
    const mixed = resolveScope(
      base({
        own: {
          roles: [{ roleCode: 'hr_branch', orgUnitId: 'cn1' }],
          userSites: [{ siteId: 's4', fromDate: '2026-01-01', toDate: null }],
        },
      }),
      T,
    );
    expect(ids(narrowScope(mixed, units, sites, 'mn').siteIds)).toEqual(['s4']);
    expect(ids(narrowScope(mixed, units, sites, 'cn1').siteIds)).toEqual(['s1', 's2']);
  });
});

describe('homeUnitOf', () => {
  const r = (roleCode: string, orgUnitId: string) => ({ roleCode, orgUnitId });
  it('company-wide admin has no home unit (sees all)', () => {
    expect(homeUnitOf(units, [r('admin', 'co')])).toBeNull();
  });
  it('branch admin defaults to the branch', () => {
    expect(homeUnitOf(units, [r('admin', 'cn1')])).toBe('cn1');
  });
  it('two branches of one region default to the region', () => {
    expect(homeUnitOf(units, [r('hr_branch', 'cn1'), r('accountant', 'cn2')])).toBe('mb');
  });
  it('branches in two regions fall back to everything', () => {
    expect(homeUnitOf(units, [r('hr_branch', 'cn1'), r('hr_branch', 'cn3')])).toBeNull();
  });
  it('site-level roles do not count', () => {
    expect(homeUnitOf(units, [r('field_officer', 'cn1')])).toBeNull();
  });
});
