import { describe, expect, it } from 'vitest';
import { INSPECTION_CRITERIA, inspectionGrade, inspectionScore } from './inspection.js';

describe('inspection', () => {
  it('weights sum to 100', () => {
    expect(INSPECTION_CRITERIA.reduce((s, c) => s + c.weight, 0)).toBe(100);
  });
  it('scores on applicable items only', () => {
    expect(
      inspectionScore([
        { weight: 20, passed: true },
        { weight: 20, passed: false },
        { weight: 60, passed: null },
      ]),
    ).toBe(50);
    expect(inspectionScore([{ weight: 10, passed: null }])).toBe(0);
    expect(inspectionScore([{ weight: 15, passed: true }])).toBe(100);
  });
  it('grades', () => {
    expect([95, 80, 60, 59.9].map(inspectionGrade)).toEqual(['good', 'fair', 'pass', 'poor']);
  });
});
