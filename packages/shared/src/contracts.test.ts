import { describe, expect, it } from 'vitest';
import {
  amendmentProblem,
  contractValueOn,
  daysBetween,
  displayStatus,
  dueExpiryMilestone,
  lineActiveOn,
  lineAmount,
  type ContractLineLite,
} from './contracts.js';

const base: ContractLineLite = {
  id: 'a',
  quantity: 2,
  unitPrice: 10_000_000,
  fromDate: '2026-01-01',
  toDate: null,
};

describe('lineActiveOn', () => {
  it('hiệu lực từ fromDate đến hết hạn hợp đồng khi toDate trống', () => {
    expect(lineActiveOn(base, '2026-12-31', '2025-12-31')).toBe(false);
    expect(lineActiveOn(base, '2026-12-31', '2026-01-01')).toBe(true);
    expect(lineActiveOn(base, '2026-12-31', '2026-12-31')).toBe(true);
    expect(lineActiveOn(base, '2026-12-31', '2027-01-01')).toBe(false);
  });
  it('closedFrom là ngày đầu tiên không còn hiệu lực', () => {
    const l = { ...base, closedFrom: '2026-06-01' };
    expect(lineActiveOn(l, '2026-12-31', '2026-05-31')).toBe(true);
    expect(lineActiveOn(l, '2026-12-31', '2026-06-01')).toBe(false);
  });
});

describe('contractValueOn: hợp đồng gốc + 2 phụ lục', () => {
  // Gốc 01/01–31/12/2026: 2 vị trí × 10 triệu. Phụ lục 1 từ 01/04: đổi giá 11 triệu (dòng gốc đóng).
  // Phụ lục 2 từ 01/07: thêm mục tiêu 1 vị trí × 8 triệu.
  const lines: ContractLineLite[] = [
    { ...base, closedFrom: '2026-04-01' },
    { id: 'b', quantity: 2, unitPrice: 11_000_000, fromDate: '2026-04-01', toDate: null },
    { id: 'c', quantity: 1, unitPrice: 8_000_000, fromDate: '2026-07-01', toDate: null },
  ];
  const v = (d: string) => contractValueOn(lines, '2026-12-31', d, 8);
  it('giá trị tháng đổi đúng theo từng ngày', () => {
    expect(v('2026-03-31').monthlyExVat).toBe(20_000_000);
    expect(v('2026-04-01').monthlyExVat).toBe(22_000_000);
    expect(v('2026-06-30').monthlyExVat).toBe(22_000_000);
    expect(v('2026-07-01').monthlyExVat).toBe(30_000_000);
    expect(v('2026-12-31').monthlyExVat).toBe(30_000_000);
  });
  it('VAT và tổng, số vị trí', () => {
    expect(v('2026-07-01')).toEqual({
      lineCount: 2,
      quantity: 3,
      monthlyExVat: 30_000_000,
      monthlyVat: 2_400_000,
      monthlyTotal: 32_400_000,
    });
  });
  it('không có giá trị trước ngày bắt đầu và sau khi hết hạn', () => {
    expect(v('2025-12-31').monthlyExVat).toBe(0);
    expect(v('2027-01-01').monthlyExVat).toBe(0);
  });
  it('gia hạn: dòng toDate trống kéo dài theo ngày hết hạn mới', () => {
    expect(contractValueOn(lines, '2027-12-31', '2027-06-01', 8).monthlyExVat).toBe(30_000_000);
  });
});

describe('lineAmount', () => {
  it('số vị trí × đơn giá × số tháng', () => {
    expect(lineAmount(2, 10_000_000, 12)).toBe(240_000_000);
  });
});

describe('displayStatus', () => {
  it('suy ra sắp hết hạn và hết hạn từ ngày', () => {
    expect(displayStatus('active', '2026-12-31', '2026-01-01')).toBe('active');
    expect(displayStatus('active', '2026-12-31', '2026-10-02')).toBe('expiring');
    expect(displayStatus('active', '2026-12-31', '2027-01-01')).toBe('expired');
    expect(displayStatus('draft', '2026-01-01', '2026-06-01')).toBe('draft');
    expect(displayStatus('terminated', '2030-01-01', '2026-06-01')).toBe('terminated');
  });
});

describe('dueExpiryMilestone', () => {
  const end = '2026-12-31';
  it('chưa tới mốc thì không báo', () => {
    expect(dueExpiryMilestone(end, '2026-09-30', [])).toBeNull();
  });
  it('báo đúng mốc và chỉ một lần', () => {
    expect(daysBetween('2026-10-02', end)).toBe(90);
    expect(dueExpiryMilestone(end, '2026-10-02', [])).toBe(90);
    expect(dueExpiryMilestone(end, '2026-10-02', [90])).toBeNull();
    expect(dueExpiryMilestone(end, '2026-11-01', [90])).toBe(60);
    expect(dueExpiryMilestone(end, '2026-12-01', [90, 60])).toBe(30);
  });
  it('sau thời gian ngừng chỉ báo mốc hiện tại, không dồn các mốc', () => {
    expect(dueExpiryMilestone(end, '2026-12-10', [])).toBe(30);
    expect(dueExpiryMilestone(end, '2026-12-10', [30])).toBeNull();
  });
  it('quá hạn thì không báo', () => {
    expect(dueExpiryMilestone(end, '2027-01-01', [])).toBeNull();
  });
});

describe('amendmentProblem', () => {
  const ctx = { contractStart: '2026-01-01', contractEnd: '2026-12-31', newLines: 0, closeLines: 0 };
  it('gia hạn cần ngày mới sau ngày hiện tại', () => {
    expect(amendmentProblem({ ...ctx, kind: 'extend', effectiveFrom: '2026-12-01' })).toMatch(
      /ngày hết hạn mới/,
    );
    expect(
      amendmentProblem({ ...ctx, kind: 'extend', effectiveFrom: '2026-12-01', newEndDate: '2026-12-31' }),
    ).toMatch(/phải sau/);
    expect(
      amendmentProblem({ ...ctx, kind: 'extend', effectiveFrom: '2026-12-01', newEndDate: '2027-12-31' }),
    ).toBeNull();
  });
  it('đổi giá cần dòng mới và dòng cũ bị thay', () => {
    expect(amendmentProblem({ ...ctx, kind: 'change_price', effectiveFrom: '2026-04-01' })).toMatch(
      /dòng mới/,
    );
    expect(
      amendmentProblem({ ...ctx, kind: 'change_price', effectiveFrom: '2026-04-01', newLines: 1 }),
    ).toMatch(/dòng cũ/);
    expect(
      amendmentProblem({
        ...ctx,
        kind: 'change_price',
        effectiveFrom: '2026-04-01',
        newLines: 1,
        closeLines: 1,
      }),
    ).toBeNull();
  });
  it('bớt mục tiêu cần dòng bị bớt; ngày hiệu lực không trước hợp đồng', () => {
    expect(amendmentProblem({ ...ctx, kind: 'remove_site', effectiveFrom: '2026-05-01' })).toMatch(
      /Chọn dòng/,
    );
    expect(
      amendmentProblem({ ...ctx, kind: 'remove_site', effectiveFrom: '2025-05-01', closeLines: 1 }),
    ).toMatch(/trước ngày bắt đầu/);
  });
});

import { requirementSpan } from './contracts.js';

describe('requirementSpan', () => {
  it('runs to contract end, or the day before the closing amendment', () => {
    expect(requirementSpan({ fromDate: '2026-01-01', toDate: null }, '2026-12-31')).toEqual({
      from: '2026-01-01',
      to: '2026-12-31',
    });
    expect(
      requirementSpan({ fromDate: '2026-01-01', toDate: null, closedFrom: '2026-07-01' }, '2026-12-31'),
    ).toEqual({ from: '2026-01-01', to: '2026-06-30' });
    expect(requirementSpan({ fromDate: '2026-01-01', toDate: '2026-03-31' }, '2026-12-31')?.to).toBe(
      '2026-03-31',
    );
  });
  it('is null when nothing is left', () => {
    expect(
      requirementSpan({ fromDate: '2026-07-01', toDate: null, closedFrom: '2026-07-01' }, '2026-12-31'),
    ).toBeNull();
  });
});
