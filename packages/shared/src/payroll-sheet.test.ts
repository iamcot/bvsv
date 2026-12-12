import { describe, expect, it } from 'vitest';
import { cleanDeductionItems, payoutAmount, payoutPlan, sumDeductionItems } from './payroll-sheet.js';

describe('khoản trừ chi tiết', () => {
  it('bỏ khóa lạ, số không và số âm; cộng các khoản', () => {
    const c = cleanDeductionItems({ advance: 2_000_000, unionFee: 30_000, bogus: 5, penalty: 0, other: -1 });
    expect(c).toEqual({ advance: 2_000_000, unionFee: 30_000 });
    expect(sumDeductionItems(c)).toBe(2_030_000);
  });
  it('đầu vào không phải object thì rỗng', () => {
    expect(cleanDeductionItems(null)).toEqual({});
    expect(cleanDeductionItems('x')).toEqual({});
  });
});

describe('payoutAmount', () => {
  it('làm tròn đến nghìn, không âm', () => {
    expect(payoutAmount(5_749_499)).toBe(5_749_000);
    expect(payoutAmount(5_749_500)).toBe(5_750_000);
    expect(payoutAmount(-10_000)).toBe(0);
  });
});

describe('payoutPlan', () => {
  it('gộp theo đơn vị chi và kênh, tính phí theo kênh, bỏ dòng 0 đồng', () => {
    const fee = (c: string | null) => (c === 'ck5' ? 22_000 : 4_400);
    const plan = payoutPlan(
      [
        { payUnitId: 'ct', payChannelId: 'ck2', amount: 6_000_000 },
        { payUnitId: 'ct', payChannelId: 'ck2', amount: 5_000_000 },
        { payUnitId: 'svfb', payChannelId: 'ck5', amount: 7_000_000 },
        { payUnitId: null, payChannelId: null, amount: 1_000_000 },
        { payUnitId: 'ct', payChannelId: 'ck2', amount: 0 },
      ],
      fee,
    );
    const ct = plan.find((g) => g.payUnitId === 'ct');
    expect(ct).toMatchObject({ transfers: 2, amount: 11_000_000, fee: 8_800 });
    expect(plan.find((g) => g.payUnitId === 'svfb')).toMatchObject({ transfers: 1, fee: 22_000 });
    expect(plan.find((g) => g.payUnitId === null)?.amount).toBe(1_000_000);
    expect(plan).toHaveLength(3);
  });
});
