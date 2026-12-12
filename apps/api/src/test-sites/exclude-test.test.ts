import { describe, expect, it } from 'vitest';
import type { Scope } from '@bvsv/shared';
import { withoutTestSites } from './exclude-test.js';

const scope: Scope = {
  userId: 'u',
  at: new Date(),
  unitIds: new Set(['o1']),
  siteIds: new Set(['a', 'b', 'c']),
};

describe('withoutTestSites', () => {
  it('drops test sites and keeps everything else', () => {
    const s = withoutTestSites(scope, new Set(['b']));
    expect([...s.siteIds].sort()).toEqual(['a', 'c']);
    expect([...s.unitIds]).toEqual(['o1']);
  });
  it('returns the same scope when there are no test sites', () => {
    expect(withoutTestSites(scope, new Set())).toBe(scope);
  });
  it('does not mutate the original scope', () => {
    withoutTestSites(scope, new Set(['a']));
    expect(scope.siteIds.size).toBe(3);
  });
});
