import { describe, expect, it } from 'vitest';
import { defaultRules, mergeRules, rulesSchema } from './rules.js';

describe('rules', () => {
  it('uses env as defaults when nothing is stored', () => {
    expect(defaultRules({ REQUEST_MAX_AGE_DAYS: '7', MANUAL_PUNCH_MONTHLY_CAP: 'x' })).toEqual({
      toleranceMin: 5,
      requestMaxAgeDays: 7,
      manualPunchMonthlyCap: 20,
      dispatchRadiusKm: 30,
      fullShiftIfPunched: false,
    });
  });
  it('stored values override defaults; broken fields fall back', () => {
    const d = defaultRules();
    expect(mergeRules({ toleranceMin: 10, requestMaxAgeDays: 9999, manualPunchMonthlyCap: 'a' }, d)).toEqual({
      ...d,
      toleranceMin: 10,
    });
    expect(mergeRules(null, d)).toEqual(d);
    expect(mergeRules({ fullShiftIfPunched: true }, d).fullShiftIfPunched).toBe(true);
    expect(mergeRules({ fullShiftIfPunched: 'yes' }, d).fullShiftIfPunched).toBe(false);
  });
  it('rejects out-of-range input', () => {
    expect(rulesSchema.safeParse({ ...defaultRules(), toleranceMin: -1 }).success).toBe(false);
    expect(rulesSchema.safeParse({ ...defaultRules(), requestMaxAgeDays: 1.5 }).success).toBe(false);
    expect(rulesSchema.safeParse(defaultRules()).success).toBe(true);
  });
});
