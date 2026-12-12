import { describe, expect, it } from 'vitest';
import { agingBucket, dueOverdueMilestone, overdueDays, receivableDueDate } from './receivables.js';

describe('receivables rules', () => {
  it('due date and overdue days', () => {
    expect(receivableDueDate('2026-11-30')).toBe('2026-12-30');
    expect(receivableDueDate('2026-12-31', 15)).toBe('2027-01-15');
    expect(overdueDays('2026-12-30', '2027-01-09')).toBe(10);
    expect(overdueDays('2026-12-30', '2026-12-20')).toBe(-10);
  });
  it('buckets', () => {
    expect([0, 1, 30, 31, 60, 61, 90, 91].map(agingBucket)).toEqual([
      'notDue',
      'd1_30',
      'd1_30',
      'd31_60',
      'd31_60',
      'd61_90',
      'd61_90',
      'd90plus',
    ]);
  });
  it('reminds once per milestone, only the highest reached', () => {
    expect(dueOverdueMilestone(0, [])).toBeNull();
    expect(dueOverdueMilestone(1, [])).toBe(1);
    expect(dueOverdueMilestone(5, [1])).toBeNull();
    expect(dueOverdueMilestone(45, [1])).toBe(30);
    expect(dueOverdueMilestone(100, [1, 30])).toBe(90);
  });
});
