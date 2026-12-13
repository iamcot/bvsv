import { describe, expect, it } from 'vitest';
import { planSplit, unitKey, type SplitUnit } from './split-customers.js';

describe('unitKey', () => {
  it('bỏ tên ngân hàng và chữ chi nhánh', () => {
    expect(unitKey('NGÂN HÀNG THƯƠNG MẠI CỔ PHẦN CÔNG THƯƠNG VIỆT NAM - CHI NHÁNH BẾN TRE')).toBe('ben tre');
    expect(unitKey('NGÂN HÀNG THƯƠNG MẠI CỔ PHẦN CÔNG THƯƠNG VIỆT NAM - CHI NHÁNH THỦ ĐỨC (NT)')).toBe(
      'thu duc',
    );
    expect(unitKey('NGÂN HÀNG THƯƠNG MẠI CỔ PHẦN CÔNG THƯƠNG VIỆT NAM - CHI NHÁNH 3 - TP. HỒ CHÍ MINH')).toBe(
      '3',
    );
  });
});

describe('planSplit', () => {
  const vtb = { id: 'v', code: 'VTB', name: 'VietinBank', taxCode: null };
  const indo = { id: 'i', code: '0300733752', name: 'Indovina', taxCode: '0300733752' };
  const u = (
    id: string,
    code: string,
    name: string,
    taxCode: string | null,
    sites = 1,
    sourceId = 'v',
  ): SplitUnit => ({
    id,
    code,
    name,
    taxCode,
    contact: null,
    sites,
    contracts: sites ? 1 : 0,
    sourceId,
  });
  const base = {
    sources: [
      { customer: vtb, group: 'VietinBank' },
      { customer: indo, group: 'Indovina' },
    ],
    existing: [vtb, indo],
  };
  it('MST làm mã, trùng/sai MST thì mã tạm, đơn vị trống bị bỏ qua', () => {
    const p = planSplit({
      ...base,
      units: [
        u('1', 'KH1', 'Chi nhánh Bến Tre', '0100111948-011'),
        u('2', 'KH2', 'Chi nhánh Kon Tum', '0100111948-011'),
        u('3', 'KH3', 'CN Lâm Đồng', '0100111948-0991'),
        u('4', 'KH4', 'Chi nhánh Hà Nội', '0100111948-001', 0),
      ],
      looseSites: [
        {
          id: 's',
          code: 'MT1',
          name: 'PGD A - Bến Tre',
          groupName: null,
          customerId: 'v',
          customerBranchId: null,
        },
      ],
    });
    expect(p.customers.map((n) => n.code)).toEqual(['0100111948-011', 'KH2', 'KH3']);
    expect(p.customers[1]!.taxCode).toBeNull();
    expect(p.skipped).toHaveLength(1);
    expect(p.looseMoves[0]!.toUnitId).toBe('1');
  });
  it('dùng lại khách đã có cùng MST và giữ đơn vị đã nằm đúng khách', () => {
    const p = planSplit({
      ...base,
      existing: [
        vtb,
        indo,
        { id: 'x', code: '0101047075', name: 'Cho thuê tài chính', taxCode: '0101047075' },
      ],
      units: [
        u('1', 'KH45', 'Công ty cho thuê', '0101047075'),
        u('2', 'KH66', 'Indovina', '0300733752', 16, 'i'),
        u('3', 'KH68', 'Indovina Bình Dương', '0300733752-004', 4, 'i'),
      ],
      looseSites: [],
    });
    expect(p.customers.map((c) => c.action)).toEqual(['reuse', 'stay', 'create']);
    expect(p.customers[2]!.group).toBe('Indovina');
  });
  it('chi nhánh số chỉ khớp chính xác, không đoán được thì chưa phân loại', () => {
    const p = planSplit({
      ...base,
      units: [u('1', 'KH1', 'CHI NHÁNH 1 - TP HỒ CHÍ MINH', '0100111948-050')],
      looseSites: [
        {
          id: 'a',
          code: 'a',
          name: 'Phan Thiết 1 - Bình Thuận',
          groupName: 'Bình Thuận',
          customerId: 'v',
          customerBranchId: null,
        },
      ],
    });
    expect(p.looseMoves[0]!.toUnitId).toBeNull();
  });
});
