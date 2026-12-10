import { describe, expect, it } from 'vitest';
import { canApproveStep, daysBetween, DEFAULT_STEPS, resolveSteps } from './flow.js';

describe('approval flow', () => {
  it('adds the higher level only when the request is older than the threshold', () => {
    expect(resolveSteps(DEFAULT_STEPS, 1).map((s) => s.role)).toEqual(['hr_branch']);
    expect(resolveSteps(DEFAULT_STEPS, 3).map((s) => s.role)).toEqual(['hr_branch']);
    expect(resolveSteps(DEFAULT_STEPS, 4).map((s) => s.role)).toEqual(['hr_branch', 'hr_head']);
  });
  it('never returns an empty flow', () => {
    expect(resolveSteps([{ role: 'hr_head', ifAgeDaysOver: 9 }], 0)).toHaveLength(1);
  });
  it('counts calendar days', () => expect(daysBetween('2026-12-01', '2026-12-04')).toBe(3));
  it('matches role at the employee unit or an ancestor, admin approves any step', () => {
    const parent = new Map<string, string | null>([
      ['co', null],
      ['mb', 'co'],
      ['cn1', 'mb'],
      ['cn2', 'mb'],
    ]);
    const step = { role: 'hr_branch' };
    expect(canApproveStep([{ code: 'hr_branch', orgUnitId: 'cn1' }], step, 'cn1', parent)).toBe(true);
    expect(canApproveStep([{ code: 'hr_branch', orgUnitId: 'cn2' }], step, 'cn1', parent)).toBe(false);
    expect(canApproveStep([{ code: 'hr_head', orgUnitId: 'mb' }], step, 'cn1', parent)).toBe(false);
    expect(canApproveStep([{ code: 'hr_branch', orgUnitId: 'mb' }], step, 'cn1', parent)).toBe(true);
    expect(canApproveStep([{ code: 'admin', orgUnitId: 'co' }], step, 'cn1', parent)).toBe(true);
  });
});
