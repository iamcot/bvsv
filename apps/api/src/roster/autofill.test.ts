import { describe, expect, it } from 'vitest';
import { autofill, type Candidate } from './autofill.js';

const cand = (id: string, over: Partial<Candidate> = {}): Candidate => ({
  id,
  rule: 'any',
  preferredShiftId: null,
  postId: null,
  available: () => true,
  ...over,
});
const need = (date: string, shiftId: string, missing: number) => ({ date, postId: 'P', shiftId, missing });

describe('autofill', () => {
  it('fills headcount with distinct people per day and reports shortage', () => {
    const r = autofill({
      needs: [need('2026-12-14', 'D', 3)],
      candidates: [cand('a'), cand('b')],
      worked: new Map(),
    });
    expect(r.entries.map((e) => e.employeeId).sort()).toEqual(['a', 'b']);
    expect(r.shortages).toEqual([{ date: '2026-12-14', postId: 'P', shiftId: 'D', missing: 1 }]);
  });

  it('respects only-rule and prefers matching shift', () => {
    const r = autofill({
      needs: [need('2026-12-14', 'N', 1), need('2026-12-14', 'D', 1)],
      candidates: [
        cand('a', { rule: 'only', preferredShiftId: 'D' }),
        cand('b', { rule: 'prefer', preferredShiftId: 'N' }),
      ],
      worked: new Map(),
    });
    const by = Object.fromEntries(r.entries.map((e) => [e.shiftTemplateId, e.employeeId]));
    expect(by).toEqual({ D: 'a', N: 'b' });
  });

  it('never gives an only-D employee a night shift', () => {
    const r = autofill({
      needs: [need('2026-12-14', 'N', 1)],
      candidates: [cand('a', { rule: 'only', preferredShiftId: 'D' })],
      worked: new Map(),
    });
    expect(r.entries).toEqual([]);
    expect(r.shortages[0]?.missing).toBe(1);
  });

  it('caps consecutive days and balances load', () => {
    const dates = Array.from({ length: 10 }, (_, i) => `2026-12-${String(10 + i).padStart(2, '0')}`);
    const r = autofill({
      needs: dates.map((d) => need(d, 'D', 1)),
      candidates: [cand('a'), cand('b')],
      worked: new Map(),
      maxConsecutive: 6,
    });
    expect(r.shortages).toEqual([]);
    const count = (id: string) => r.entries.filter((e) => e.employeeId === id).length;
    expect(Math.abs(count('a') - count('b'))).toBeLessThanOrEqual(2);
  });

  it('skips people already working that day elsewhere', () => {
    const r = autofill({
      needs: [need('2026-12-14', 'D', 1)],
      candidates: [cand('a'), cand('b')],
      worked: new Map([['a', new Set(['2026-12-14'])]]),
    });
    expect(r.entries[0]?.employeeId).toBe('b');
  });
});
