import { describe, expect, it } from 'vitest';
import {
  coverageMinutes,
  dayWindow,
  lineAmountByHours,
  lineHours,
  scheduledDays,
  localMs,
} from './acceptance.js';

const h = (day: string, hh: number, mm = 0) => localMs(day, hh * 60 + mm);

describe('scheduledDays', () => {
  it('counts calendar and working days', () => {
    expect(scheduledDays('2026-12', 'all_days')).toHaveLength(31);
    expect(scheduledDays('2026-12', 'workdays')).toHaveLength(23); // T12/2026: 23 ngày Thứ Hai–Thứ Sáu
  });
});

describe('coverageMinutes', () => {
  const d = '2026-12-10';
  it('does not double count overlapping shifts for one slot', () => {
    const a = [h(d, 6), h(d, 18)] as const;
    const b = [h(d, 17), h(d, 23)] as const;
    expect(coverageMinutes([a, b], 1)).toBe(17 * 60);
  });
  it('counts two people at once when two slots are required', () => {
    const a = [h(d, 6), h(d, 18)] as const;
    expect(coverageMinutes([a, a], 2)).toBe(24 * 60);
    expect(coverageMinutes([a, a], 1)).toBe(12 * 60);
  });
  it('clips to the window', () => {
    const w = dayWindow(d, { startTime: '06:00', endTime: '18:00', crossesMidnight: false });
    expect(coverageMinutes([[h(d, 5), h(d, 19)]], 1, w)).toBe(12 * 60);
  });
  it('handles a night shift across midnight', () => {
    const w = dayWindow(d, { startTime: '18:00', endTime: '06:00', crossesMidnight: true });
    expect(coverageMinutes([[h(d, 18), h(d, 30)]], 1, w)).toBe(12 * 60);
  });
});

describe('lineHours and amount (biên bản mẫu: 744 + 276 = 1020 giờ)', () => {
  const none = new Map<string, number>();
  it('full staffing gives full month price', () => {
    const days = new Map(scheduledDays('2026-12', 'all_days').map((x) => [x, 24 * 60] as const));
    const r = lineHours({
      month: '2026-12',
      schedule: 'all_days',
      hoursPerDay: 24,
      quantity: 1,
      span: { from: '2026-01-01', to: '2026-12-31' },
      actualMinutesByDay: days,
    });
    expect(r).toEqual({ requiredFullMonth: 744, requiredActive: 744, actual: 744 });
    expect(lineAmountByHours(1, 20_000_000, r)).toBe(20_000_000);
  });
  it('missing hours reduce proportionally; extra hours are capped', () => {
    const days = new Map(scheduledDays('2026-12', 'all_days').map((x) => [x, 36 * 60] as const));
    days.set('2026-12-01', 12 * 60);
    const r = lineHours({
      month: '2026-12',
      schedule: 'all_days',
      hoursPerDay: 24,
      quantity: 1,
      span: { from: '2026-12-01', to: '2026-12-31' },
      actualMinutesByDay: days,
    });
    expect(r.actual).toBe(732);
    expect(lineAmountByHours(1, 744_000, r)).toBe(732_000);
  });
  it('partial month is prorated by the days the line is active', () => {
    const r = lineHours({
      month: '2026-12',
      schedule: 'all_days',
      hoursPerDay: 24,
      quantity: 2,
      span: { from: '2026-12-16', to: '2026-12-31' },
      actualMinutesByDay: new Map(scheduledDays('2026-12', 'all_days').map((x) => [x, 48 * 60] as const)),
    });
    expect(r.requiredFullMonth).toBe(1488);
    expect(r.requiredActive).toBe(16 * 48);
    expect(lineAmountByHours(2, 10_000_000, r)).toBe(Math.round((20_000_000 * 768) / 1488));
  });
  it('no span or no staffing is zero', () => {
    expect(
      lineHours({
        month: '2026-12',
        schedule: 'workdays',
        hoursPerDay: 12,
        quantity: 1,
        span: null,
        actualMinutesByDay: none,
      }).actual,
    ).toBe(0);
    expect(lineAmountByHours(1, 1000, { requiredFullMonth: 0, actual: 0 })).toBe(0);
  });
});
