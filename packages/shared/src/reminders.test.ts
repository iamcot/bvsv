import { describe, expect, it } from 'vitest';
import {
  ageAt,
  fieldValueProblem,
  parseFieldDate,
  daysUntil,
  leadLabel,
  nextOccurrence,
  reminderDue,
  reminderFireAt,
  yearlyOccurrence,
} from './reminders.js';

const bday = {
  eventDate: '1980-01-01',
  eventTime: '08:00',
  repeat: 'yearly' as const,
  leadDays: 1,
  leadHours: 0,
};

describe('nextOccurrence', () => {
  it('yearly: this year if not yet passed, else next year', () => {
    expect(nextOccurrence('1980-01-01', 'yearly', '2026-12-18')).toBe('2027-01-01');
    expect(nextOccurrence('1980-12-18', 'yearly', '2026-12-18')).toBe('2026-12-18');
    expect(nextOccurrence('1980-12-19', 'yearly', '2026-12-18')).toBe('2026-12-19');
  });
  it('29/2 falls on 28/2 in a common year', () => {
    expect(yearlyOccurrence('2000-02-29', 2027)).toBe('2027-02-28');
    expect(yearlyOccurrence('2000-02-29', 2028)).toBe('2028-02-29');
  });
  it('once: past is null', () => {
    expect(nextOccurrence('2026-12-01', 'none', '2026-12-18')).toBeNull();
    expect(nextOccurrence('2026-12-20', 'none', '2026-12-18')).toBe('2026-12-20');
  });
});

describe('reminderFireAt', () => {
  it('uses Vietnam time and subtracts days and hours', () => {
    expect(reminderFireAt('2027-01-01', '08:00', 1, 0).toISOString()).toBe('2026-12-31T01:00:00.000Z');
    expect(reminderFireAt('2027-01-01', '08:00', 0, 3).toISOString()).toBe('2026-12-31T22:00:00.000Z');
    expect(reminderFireAt('2027-01-01', '08:00', 2, 6).toISOString()).toBe('2026-12-29T19:00:00.000Z');
  });
});

describe('reminderDue', () => {
  it('not yet at fire time', () => {
    // 1/1 08:00 VN, nhắc trước 1 ngày → 31/12 08:00 VN = 01:00Z
    expect(reminderDue(bday, new Date('2026-12-31T00:59:00Z'))).toBeNull();
  });
  it('due from the fire time until the event passes', () => {
    expect(reminderDue(bday, new Date('2026-12-31T01:00:00Z'))).toBe('2027-01-01');
    expect(reminderDue(bday, new Date('2027-01-01T05:00:00Z'))).toBe('2027-01-01');
  });
  it('after the day, the next cycle waits a year', () => {
    expect(reminderDue(bday, new Date('2027-01-02T05:00:00Z'))).toBeNull();
  });
  it('created late still fires at the next scan', () => {
    expect(reminderDue({ ...bday, leadDays: 30 }, new Date('2026-12-28T00:00:00Z'))).toBe('2027-01-01');
  });
  it('once and past never fires', () => {
    expect(
      reminderDue({ ...bday, repeat: 'none', eventDate: '2026-11-01' }, new Date('2026-12-18T00:00:00Z')),
    ).toBeNull();
  });
});

describe('helpers', () => {
  it('daysUntil, leadLabel, ageAt', () => {
    expect(daysUntil('2027-01-01', '2026-12-31')).toBe(1);
    expect(daysUntil('2026-12-31', '2026-12-31')).toBe(0);
    expect(leadLabel(1, 0)).toBe('trước 1 ngày');
    expect(leadLabel(2, 3)).toBe('trước 2 ngày 3 giờ');
    expect(leadLabel(0, 0)).toBe('đúng ngày');
    expect(ageAt(1980, '2027-01-01')).toBe(47);
    expect(ageAt(null, '2027-01-01')).toBeNull();
  });
  it('field values', () => {
    expect(parseFieldDate('1980-01-01')).toEqual({ ymd: '1980-01-01', year: 1980 });
    expect(parseFieldDate('02-29')).toEqual({ ymd: '2000-02-29', year: null });
    expect(parseFieldDate('04-31')).toBeNull();
    expect(fieldValueProblem('date', '04-31')).toBe('Ngày không hợp lệ');
    expect(fieldValueProblem('date', '01-01')).toBeNull();
    expect(fieldValueProblem('phone', '0903 123 456')).toBeNull();
    expect(fieldValueProblem('phone', 'abc')).not.toBeNull();
    expect(fieldValueProblem('email', 'a@b.vn')).toBeNull();
    expect(fieldValueProblem('url', 'abc')).not.toBeNull();
    expect(fieldValueProblem('number', '12.5')).toBeNull();
    expect(fieldValueProblem('text', '  ')).toBe('Chưa nhập giá trị');
  });
});
