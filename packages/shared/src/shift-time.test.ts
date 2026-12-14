import { describe, expect, it } from 'vitest';
import {
  computeDay,
  inWindow,
  nightMinutesBetween,
  shiftOccurrence,
  type ShiftTemplateTimes,
} from './shift-time.js';

const day: ShiftTemplateTimes = {
  startTime: '07:00',
  endTime: '19:00',
  crossesMidnight: false,
  checkinFrom: '06:00',
  checkinTo: '08:00',
  checkoutFrom: '18:30',
  checkoutTo: '20:30',
  lockAfterMin: 120,
  paidHours: 12,
  workUnits: 1.5,
};
const night: ShiftTemplateTimes = {
  ...day,
  startTime: '19:00',
  endTime: '07:00',
  crossesMidnight: true,
  checkinFrom: '18:00',
  checkinTo: '20:00',
  checkoutFrom: '06:30',
  checkoutTo: '08:30',
};
const z = (s: string) => new Date(s);

describe('shiftOccurrence', () => {
  it('day shift: VN 07:00 is 00:00 UTC, windows and lock', () => {
    const o = shiftOccurrence('2026-12-10', day);
    expect(o.startAt).toEqual(z('2026-12-10T00:00:00Z'));
    expect(o.endAt).toEqual(z('2026-12-10T12:00:00Z'));
    expect(o.checkinFrom).toEqual(z('2026-12-09T23:00:00Z'));
    expect(o.checkinTo).toEqual(z('2026-12-10T01:00:00Z'));
    expect(o.checkoutTo).toEqual(z('2026-12-10T13:30:00Z'));
    expect(o.lockAt).toEqual(z('2026-12-10T14:00:00Z'));
  });
  it('night shift belongs to the start day and ends next morning', () => {
    const o = shiftOccurrence('2026-12-10', night);
    expect(o.startAt).toEqual(z('2026-12-10T12:00:00Z'));
    expect(o.endAt).toEqual(z('2026-12-11T00:00:00Z'));
    expect(o.checkoutFrom).toEqual(z('2026-12-10T23:30:00Z'));
    expect(o.checkoutTo).toEqual(z('2026-12-11T01:30:00Z'));
    expect(o.lockAt).toEqual(z('2026-12-11T02:00:00Z'));
  });
  it('24h shift 07:00 to 07:00', () => {
    const o = shiftOccurrence('2026-12-10', {
      ...day,
      startTime: '07:00',
      endTime: '07:00',
      crossesMidnight: true,
      checkoutFrom: '06:30',
      checkoutTo: '08:30',
    });
    expect(o.endAt.getTime() - o.startAt.getTime()).toBe(24 * 3600_000);
    expect(o.checkoutFrom).toEqual(z('2026-12-10T23:30:00Z'));
  });
  it('inWindow is inclusive', () => {
    const o = shiftOccurrence('2026-12-10', day);
    expect(inWindow(o.checkinFrom, o.checkinFrom, o.checkinTo)).toBe(true);
    expect(inWindow(z('2026-12-10T01:00:01Z'), o.checkinFrom, o.checkinTo)).toBe(false);
  });
});

describe('nightMinutesBetween', () => {
  it('counts only 22:00-06:00 VN', () => {
    // 19:00→07:00 VN = 12:00→00:00 UTC; đêm = 22:00→06:00 = 8h
    expect(nightMinutesBetween(z('2026-12-10T12:00:00Z'), z('2026-12-11T00:00:00Z'))).toBe(480);
    expect(nightMinutesBetween(z('2026-12-10T00:00:00Z'), z('2026-12-10T12:00:00Z'))).toBe(0);
  });
});

describe('computeDay', () => {
  const o = shiftOccurrence('2026-12-10', day);
  it('full shift on time = full work units', () => {
    const r = computeDay(o, day, z('2026-12-10T00:00:00Z'), z('2026-12-10T12:00:00Z'));
    expect(r).toMatchObject({
      status: 'ok',
      workedMinutes: 720,
      workUnits: 1.5,
      lateMinutes: 0,
      earlyMinutes: 0,
    });
  });
  it('late beyond tolerance, within tolerance is ignored', () => {
    expect(computeDay(o, day, z('2026-12-10T00:20:00Z'), z('2026-12-10T12:00:00Z'))).toMatchObject({
      status: 'late',
      lateMinutes: 20,
    });
    expect(computeDay(o, day, z('2026-12-10T00:04:00Z'), z('2026-12-10T12:00:00Z')).status).toBe('ok');
  });
  it('partial shift scales units; early leave counted', () => {
    const r = computeDay(o, day, z('2026-12-10T00:00:00Z'), z('2026-12-10T06:00:00Z'));
    expect(r.workUnits).toBe(0.75);
    expect(r.earlyMinutes).toBe(360);
  });
  it('fullShiftIfPunched: both punches = full units, no late/early; missing punch still counts as missing', () => {
    const on = { fullShiftIfPunched: true };
    const r = computeDay(o, day, z('2026-12-10T01:00:00Z'), z('2026-12-10T08:00:00Z'), on);
    expect(r).toMatchObject({ status: 'ok', workUnits: 1.5, lateMinutes: 0, earlyMinutes: 0, workedMinutes: 420 });
    expect(computeDay(o, day, z('2026-12-10T01:00:00Z'), null, on).status).toBe('missing_out');
    expect(computeDay(o, day, null, null, on).status).toBe('absent');
  });
  it('missing punches', () => {
    expect(computeDay(o, day, z('2026-12-10T00:00:00Z'), null).status).toBe('missing_out');
    expect(computeDay(o, day, null, z('2026-12-10T12:00:00Z')).status).toBe('missing_in');
    expect(computeDay(o, day, null, null).status).toBe('absent');
  });
});
