import { describe, expect, it } from 'vitest';
import {
  grantCovers,
  lockedPortion,
  isDateLocked,
  lockDateProblem,
  monthRange,
  unlockRequestSchema,
} from './book-lock.js';

describe('khóa sổ', () => {
  it('ngày <= mốc bị khóa, chưa có mốc thì không', () => {
    expect(isDateLocked('2026-11-30', '2026-11-30')).toBe(true);
    expect(isDateLocked(new Date('2026-11-15T00:00:00Z'), '2026-11-30')).toBe(true);
    expect(isDateLocked('2026-12-01', '2026-11-30')).toBe(false);
    expect(isDateLocked('2020-01-01', null)).toBe(false);
  });
  it('mốc khóa chỉ đến hôm qua theo giờ Việt Nam', () => {
    const now = new Date('2026-12-17T01:00:00Z'); // 08:00 17/12 VN
    expect(lockDateProblem('2026-12-16', now)).toBeNull();
    expect(lockDateProblem('2026-12-17', now)).not.toBeNull();
    expect(lockDateProblem('2026-02-30', now)).not.toBeNull();
    // 20:00 UTC 16/12 = 03:00 17/12 VN: hôm nay đã là 17
    expect(lockDateProblem('2026-12-16', new Date('2026-12-16T20:00:00Z'))).toBeNull();
    expect(lockDateProblem('2026-12-17', new Date('2026-12-16T20:00:00Z'))).not.toBeNull();
  });
  it('quyền mở khóa theo người, nhóm, ngày và hạn', () => {
    const g = [
      {
        requesterId: 'u1',
        domains: ['attendance'] as const,
        fromDate: '2026-11-01',
        toDate: '2026-11-10',
        expiresAt: '2026-12-18T00:00:00.000Z',
      },
    ];
    const now = new Date('2026-12-17T00:00:00Z');
    expect(grantCovers(g, ['u1'], 'attendance', '2026-11-05', '2026-11-05', now)).toBe(true);
    expect(grantCovers(g, ['u2'], 'attendance', '2026-11-05', '2026-11-05', now)).toBe(false);
    expect(grantCovers(g, ['u1'], 'payroll', '2026-11-05', '2026-11-05', now)).toBe(false);
    expect(grantCovers(g, ['u1'], 'attendance', '2026-11-11', '2026-11-11', now)).toBe(false);
    expect(
      grantCovers(g, ['u1'], 'attendance', '2026-11-05', '2026-11-05', new Date('2026-12-19T00:00:00Z')),
    ).toBe(false);
  });
  it('phần bị khóa của một khoảng', () => {
    expect(lockedPortion('2026-11-20', '2026-12-05', '2026-11-30')).toEqual({
      from: '2026-11-20',
      to: '2026-11-30',
    });
    expect(lockedPortion('2026-12-01', '2026-12-05', '2026-11-30')).toBeNull();
    expect(lockedPortion('2026-11-01', '2026-11-05', '2026-11-30')).toEqual({
      from: '2026-11-01',
      to: '2026-11-05',
    });
  });
  it('khoảng tháng và kiểm tra đơn xin', () => {
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    const bad = unlockRequestSchema.safeParse({
      domains: ['payroll'],
      fromDate: '2026-11-10',
      toDate: '2026-11-01',
      reason: 'Sửa sai số công tháng 11',
    });
    expect(bad.success).toBe(false);
    const ok = unlockRequestSchema.parse({
      domains: ['payroll'],
      fromDate: '2026-11-01',
      toDate: '2026-11-10',
      reason: 'Sửa sai số công tháng 11',
    });
    expect(ok.hours).toBe(24);
  });
});
