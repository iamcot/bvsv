import { describe, expect, it } from 'vitest';
import { rankCandidates, type RankInput } from './dispatch-candidates.js';

const c = (fullName: string, p: Partial<RankInput> = {}): RankInput => ({
  fullName,
  branchId: 'b2',
  regionId: 'r2',
  distanceKm: null,
  state: 'free',
  ...p,
});

describe('rankCandidates', () => {
  it('free first, then within radius, same branch, same region, others; nearer first', () => {
    const out = rankCandidates(
      [
        c('Xa khác miền', { distanceKm: 200 }),
        c('Cùng miền', { regionId: 'r1', distanceKm: 80 }),
        c('Cùng chi nhánh', { branchId: 'b1', regionId: 'r1' }),
        c('Gần 12', { distanceKm: 12 }),
        c('Gần 3', { distanceKm: 3, regionId: 'r1' }),
        c('Bận gần', { distanceKm: 1, state: 'busy' }),
      ],
      { branchId: 'b1', regionId: 'r1' },
      30,
    );
    expect(out.map((x) => x.fullName)).toEqual([
      'Gần 3',
      'Gần 12',
      'Cùng chi nhánh',
      'Cùng miền',
      'Xa khác miền',
      'Bận gần',
    ]);
    expect(out.map((x) => x.tier)).toEqual([0, 0, 1, 2, 3, 0]);
  });
});
