import { describe, expect, it } from 'vitest';
import { withWorkUnit, workUnitOptions, type WorkUnitNode } from './work-unit.js';

const tree: WorkUnitNode[] = [
  { id: 'co', parentId: null, kind: 'company', name: 'Sao Vàng', inScope: true },
  { id: 'mn', parentId: 'co', kind: 'region', name: 'Miền Nam', inScope: true },
  { id: 'mb', parentId: 'co', kind: 'region', name: 'Miền Bắc', inScope: true },
  { id: 'hn', parentId: 'mb', kind: 'branch', name: 'Hà Nội', inScope: true },
  { id: 'hp', parentId: 'mb', kind: 'branch', name: 'Hải Phòng', inScope: true, isActive: false },
  { id: 'hcm', parentId: 'mn', kind: 'branch', name: 'TP.HCM', inScope: true },
];

describe('workUnitOptions', () => {
  it('lists regions then their active branches, without the company root', () => {
    expect(workUnitOptions(tree).map((o) => o.label)).toEqual([
      'Miền Bắc',
      '— Hà Nội',
      'Miền Nam',
      '— TP.HCM',
    ]);
  });
  it('shows branches flat when their region is out of scope', () => {
    const two = tree.map((u) => (u.kind === 'branch' ? u : { ...u, inScope: false }));
    expect(workUnitOptions(two).map((o) => o.label)).toEqual(['Hà Nội', 'TP.HCM']);
  });
  it('a single-branch user has one option (picker hidden)', () => {
    const one = tree.map((u) => ({ ...u, inScope: u.id === 'hn' }));
    expect(workUnitOptions(one)).toHaveLength(1);
  });
});

describe('withWorkUnit', () => {
  it('appends to an existing query or starts one', () => {
    expect(withWorkUnit('/api/sites?pageSize=200', 'u1')).toBe('/api/sites?pageSize=200&workUnit=u1');
    expect(withWorkUnit('/api/customers', 'u1')).toBe('/api/customers?workUnit=u1');
    expect(withWorkUnit('/api/customers', '')).toBe('/api/customers');
  });
});
