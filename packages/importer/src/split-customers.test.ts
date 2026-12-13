import { describe, expect, it } from 'vitest';
import { planSplit, unitKey } from './split-customers.js';

describe('unitKey', () => {
  it('bỏ tên ngân hàng và chữ chi nhánh', () => {
    expect(unitKey('NGÂN HÀNG THƯƠNG MẠI CỔ PHẦN CÔNG THƯƠNG VIỆT NAM - CHI NHÁNH BẾN TRE')).toBe('ben tre');
    expect(unitKey('Vietinbank - Chi Nhánh Thủ Đức')).toBe('thu duc');
  });
});

describe('planSplit', () => {
  const vtb = { id: 'v', code: 'VTB', name: 'VietinBank', taxCode: null };
  const b = (id: string, code: string, name: string, taxCode: string | null) => ({
    id, code, name, taxCode, contact: null, sites: 1, contracts: 1,
  });
  it('dùng MST làm mã, tránh trùng, ghép mục tiêu theo tên', () => {
    const p = planSplit({
      vtb,
      branches: [b('1', 'KH1', 'Chi nhánh Bến Tre', '0100111948-011'), b('2', 'KH2', 'Chi nhánh Kon Tum', '0100111948-011'), b('3', 'KH3', 'CN Lâm Đồng', '0100111948-0991')],
      looseSites: [{ id: 's', code: 'MT1', name: 'PGD A - Bến Tre', groupName: null, customerId: 'v', customerBranchId: null }],
      existingCodes: new Set(),
      others: [],
    });
    expect(p.newCustomers.map((n) => n.code)).toEqual(['0100111948-011', 'KH2', 'KH3']);
    expect(p.newCustomers[2]!.taxCode).toBeNull();
    expect(p.looseMoves[0]!.toBranchId).toBe('1');
    expect(p.warnings.length).toBe(2);
  });
});
