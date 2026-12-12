import { describe, expect, it } from 'vitest';
import { allocateByMinutes, computePay, profitOf, type WageTerms } from './payroll.js';

const monthly: WageTerms = {
  basis: 'monthly',
  amount: 8_320_000,
  standardHours: 208,
  nightPercent: 30,
  overtimePercent: 150,
  insured: true,
};

describe('computePay', () => {
  it('đủ giờ chuẩn: lương cơ bản bằng lương tháng, không làm thêm', () => {
    const p = computePay(monthly, { workedMinutes: 208 * 60, nightMinutes: 0, holidayExtraHours: 0 });
    expect(p.hourlyRate).toBe(40_000);
    expect(p.basePay).toBe(8_320_000);
    expect(p.overtimePay).toBe(0);
    expect(p.employeeInsurance).toBe(873_600);
    expect(p.employerInsurance).toBe(1_788_800);
    expect(p.net).toBe(8_320_000 - 873_600);
  });
  it('thiếu giờ thì trừ theo tỷ lệ', () => {
    const p = computePay(monthly, { workedMinutes: 104 * 60, nightMinutes: 0, holidayExtraHours: 0 });
    expect(p.basePay).toBe(4_160_000);
  });
  it('vượt giờ chuẩn trả làm thêm 150%, giờ đêm cộng 30%, lễ cộng phần hệ số', () => {
    const p = computePay(
      monthly,
      { workedMinutes: 228 * 60, nightMinutes: 100 * 60, holidayExtraHours: 8 * 2 },
      500_000,
      100_000,
    );
    expect(p.overtimeHours).toBe(20);
    expect(p.overtimePay).toBe(20 * 40_000 * 1.5);
    expect(p.nightPay).toBe(100 * 40_000 * 0.3);
    expect(p.holidayPay).toBe(16 * 40_000);
    expect(p.gross).toBe(8_320_000 + 1_200_000 + 1_200_000 + 640_000 + 500_000);
    expect(p.net).toBe(p.gross - 873_600 - 100_000);
  });
  it('lương giờ không đóng bảo hiểm trên lương tháng', () => {
    const p = computePay(
      { ...monthly, basis: 'hourly', amount: 35_000 },
      { workedMinutes: 100 * 60, nightMinutes: 0, holidayExtraHours: 0 },
    );
    expect(p.basePay).toBe(3_500_000);
    expect(p.employeeInsurance).toBe(0);
  });
  it('không đóng bảo hiểm khi insured = false', () => {
    const p = computePay(
      { ...monthly, insured: false },
      { workedMinutes: 60, nightMinutes: 0, holidayExtraHours: 0 },
    );
    expect(p.employerInsurance).toBe(0);
  });
});

describe('allocateByMinutes', () => {
  it('tổng các phần luôn bằng khoản gốc', () => {
    const out = allocateByMinutes(1_000_000, { a: 100, b: 100, c: 100 });
    expect(Object.values(out).reduce((n, v) => n + v, 0)).toBe(1_000_000);
  });
  it('chia theo tỷ lệ giờ, bỏ mục tiêu 0 giờ', () => {
    expect(allocateByMinutes(900, { a: 600, b: 300, c: 0 })).toEqual({ a: 600, b: 300 });
  });
  it('không có giờ thì không chia', () => {
    expect(allocateByMinutes(900, {})).toEqual({});
  });
});

describe('profitOf', () => {
  it('biên lợi nhuận null khi chưa có doanh thu', () => {
    expect(profitOf(0, 100)).toEqual({ profit: -100, margin: null });
    expect(profitOf(1000, 800)).toEqual({ profit: 200, margin: 0.2 });
  });
});
