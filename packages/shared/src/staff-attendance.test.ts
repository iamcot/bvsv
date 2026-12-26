import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STAFF_CONFIG,
  staffConfigSchema,
  staffTimeFlags,
  summarizeStaffDay,
  weekdayOf,
} from './staff-attendance.js';

const cfg = DEFAULT_STAFF_CONFIG;
/** Giờ Việt Nam -> Date UTC. */
const vn = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`);
const FRI = '2026-12-25';
const SUN = '2026-12-27';

describe('staff attendance', () => {
  it('defaults to face and 30 km', () => {
    expect(cfg.method).toBe('face');
    expect(cfg.radiusM).toBe(30_000);
    expect(staffConfigSchema.safeParse({ ...cfg, endTime: '07:00' }).success).toBe(false);
  });

  it('flags late only after the grace period', () => {
    expect(weekdayOf(SUN)).toBe(7);
    expect(staffTimeFlags('in', vn(FRI, '08:10'), FRI, cfg)).toEqual([]);
    expect(staffTimeFlags('in', vn(FRI, '08:11'), FRI, cfg)).toEqual(['late']);
    expect(staffTimeFlags('out', vn(FRI, '16:59'), FRI, cfg)).toEqual(['early_leave']);
    expect(staffTimeFlags('in', vn(SUN, '10:00'), SUN, cfg)).toEqual(['off_day']);
  });

  it('gives a full work unit for any punch and only logs what is off', () => {
    const late = { kind: 'in' as const, at: vn(FRI, '10:00'), flags: ['late', 'out_of_range'] };
    expect(summarizeStaffDay([late], false)).toMatchObject({
      workUnits: 1,
      flags: ['late', 'out_of_range'],
    });
    expect(summarizeStaffDay([late], true).flags).toContain('missing_out');
    const early = { kind: 'out' as const, at: vn(FRI, '12:00'), flags: ['early_leave'] };
    const full = { kind: 'out' as const, at: vn(FRI, '17:05'), flags: [] };
    const day = summarizeStaffDay([full, late, early], true);
    expect(day.out).toBe(full);
    expect(day.flags).not.toContain('early_leave');
    expect(summarizeStaffDay([], true).workUnits).toBe(0);
  });
});
