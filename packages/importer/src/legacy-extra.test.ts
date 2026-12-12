import { describe, expect, it } from 'vitest';
import { parseInserts } from './legacy-sql.js';
import { planLegacyReceivables } from './legacy-receivables.js';
import { costCategory, planLegacyCosts, splitAmount } from './legacy-costs.js';
import { groupKey, pairSites, siteKey, type MergeCandidate } from './site-merge.js';

// Dữ liệu giả.
const SCRIPT = `
INSERT [dbo].[C_HopDong] ([IdHopDong], [SoHopDong], [IsDelete]) VALUES (1, N'HD-1', NULL)
INSERT [dbo].[C_HopDong] ([IdHopDong], [SoHopDong], [IsDelete]) VALUES (2, N'HD-XOA', 1)
INSERT [dbo].[C_KhoanChiPhi] ([IdKhoanChiPhi], [IdHopDong], [dtNgayChi], [NoiDungChi], [SoTien], [NguoiDeNghi]) VALUES (1, 1, CAST(N'2026-03-31T00:00:00.000' AS DateTime), N'Chi Lương 1', 1000.4, N'A')
INSERT [dbo].[C_KhoanChiPhi] ([IdKhoanChiPhi], [IdHopDong], [dtNgayChi], [NoiDungChi], [SoTien], [NguoiDeNghi]) VALUES (2, 1, CAST(N'2026-03-31T00:00:00.000' AS DateTime), N'Mua đồng phục', 500, NULL)
INSERT [dbo].[C_KhoanChiPhi] ([IdKhoanChiPhi], [IdHopDong], [dtNgayChi], [NoiDungChi], [SoTien], [NguoiDeNghi]) VALUES (3, 1, CAST(N'2026-03-31T00:00:00.000' AS DateTime), N'Chi BHXH', 0, NULL)
INSERT [dbo].[C_KhoanChiPhi] ([IdKhoanChiPhi], [IdHopDong], [dtNgayChi], [NoiDungChi], [SoTien], [NguoiDeNghi]) VALUES (4, 2, CAST(N'2026-03-31T00:00:00.000' AS DateTime), N'Chi', 10, NULL)
`;

describe('legacy costs', () => {
  it('plans costs per contract and skips zero or deleted', () => {
    const p = planLegacyCosts(parseInserts(SCRIPT));
    expect(p.costs).toEqual([
      expect.objectContaining({
        legacyId: 1,
        contractNumber: 'HD-1',
        month: '2026-03',
        amount: 1000,
        category: 'other',
      }),
      expect.objectContaining({ legacyId: 2, category: 'equipment', requester: null }),
    ]);
    expect(p.skipped).toHaveLength(2);
  });

  it('classifies content', () => {
    expect(costCategory('Chi đóng BHXH 21.5%')).toBe('other');
    expect(costCategory('Trang bị bộ đàm')).toBe('equipment');
  });

  it('splits amounts by weight, remainder to the largest', () => {
    const r = splitAmount(
      100,
      new Map([
        ['a', 1],
        ['b', 2],
        ['c', 0],
      ]),
    );
    expect(Object.fromEntries(r)).toEqual({ a: 33, b: 67 });
    expect(splitAmount(100, new Map([['a', 0]])).size).toBe(0);
  });
});

const c = (code: string, name: string, group: string): MergeCandidate => ({
  id: code,
  code,
  name,
  address: null,
  group,
});
const BANK = 'NGÂN HÀNG THƯƠNG MẠI CỔ PHẦN CÔNG THƯƠNG VIỆT NAM - CHI NHÁNH';

describe('site merge pairing', () => {
  it('normalizes group and place names', () => {
    expect(groupKey(`${BANK} KCN BIÊN HÒA`)).toBe('kcn bien hoa');
    expect(groupKey('VTB - Chi Nhánh Ninh Thuận')).toBe('ninh thuan');
    expect(siteKey('Phòng giao dịch Cần Giuộc')).toBe(siteKey('PGD Cần Giuộc'));
    expect(siteKey('Trụ sở Chi nhánh')).toBe('tscn');
  });

  it('pairs one-to-one, prefers exact names and same-named groups, leaves ties for review', () => {
    const keep = [
      c('a-tscn', 'TSCN - An Giang', 'An Giang'),
      c('a-tscn-ap', 'TSCN (Áp tải) - An Giang', 'An Giang'),
      c('a-pgd', 'PGD Hòn Đất - An Giang', 'An Giang'),
      c('tg-pgd', 'PGD Châu Thành - Tiền Giang', 'Tiền Giang'),
      c('tb-pgd', 'PGD X - Trảng Bàng', 'Trảng Bàng'),
      c('nt-1', 'Trụ sở Chi Nhánh - Ninh Thuận', 'Ninh Thuận'),
      c('nt-2', 'Trụ sở Chi Nhánh - Ninh Thuận', 'Ninh Thuận'),
    ];
    const drop = [
      c('MT1', 'Trụ sở chi nhánh - CHI NHÁNH AN GIANG', `${BANK} AN GIANG`),
      c('MT2', 'PGD Hòn Đất và ATM - CHI NHÁNH AN GIANG', `${BANK} AN GIANG`),
      c('MT3', 'PGD Châu Thành - CHI NHÁNH TIỀN GIANG', `${BANK} TIỀN GIANG`),
      c('MT4', 'PGD Châu Thành - CHI NHÁNH TÂY TIỀN GIANG', `${BANK} TÂY TIỀN GIANG`),
      c('MT5', 'PGD X - CHI NHÁNH KCN TRẢNG BÀNG', `${BANK} KCN TRẢNG BÀNG`),
      c('MT6', 'Trụ sở Chi Nhánh - CHI NHÁNH NINH THUẬN', `${BANK} NINH THUẬN`),
    ];
    const r = pairSites(keep, drop);
    expect(r.pairs.map((p) => `${p.keep.code}<${p.drop.code}:${p.how}`).sort()).toEqual([
      'a-pgd<MT2:loose',
      'a-tscn<MT1:exact',
      'tb-pgd<MT5:exact',
      'tg-pgd<MT3:exact',
    ]);
    expect(r.ambiguous.map((a) => a.site.code).sort()).toEqual(['a-tscn-ap', 'nt-1', 'nt-2']);
    const manual = pairSites(keep, drop, { pairs: { 'nt-1': 'MT6' }, exclude: ['tb-pgd'] });
    expect(manual.pairs.find((p) => p.keep.code === 'nt-1')?.how).toBe('manual');
    expect(manual.pairs.some((p) => p.keep.code === 'tb-pgd')).toBe(false);
  });
});

describe('legacy receivables', () => {
  const S = `
INSERT [dbo].[C_HopDong] ([IdHopDong], [SoHopDong], [IsDelete]) VALUES (1, N'HD-1', NULL)
INSERT [dbo].[C_HopDong] ([IdHopDong], [SoHopDong], [IsDelete]) VALUES (2, N'HD-XOA', 1)
INSERT [dbo].[C_PhuLuc] ([IdPhuLuc], [IdHopDong], [SoPhuLuc], [dtNgayKy], [dtNgayHetHan]) VALUES (7, 1, N'PL01', CAST(N'2026-07-01T00:00:00.000' AS DateTime), CAST(N'2026-12-31T00:00:00.000' AS DateTime))
INSERT [dbo].[C_ThanhToan] ([IdThanhToan], [IdHopDong], [SoTien], [dtNgayThanhToanTu], [dtNgayThanhToanDen], [cbPhanLoai], [IdPhuLuc]) VALUES (1, 1, 27000000, CAST(N'2026-01-01T00:00:00.000' AS DateTime), CAST(N'2026-01-31T00:00:00.000' AS DateTime), 0, NULL)
INSERT [dbo].[C_ThanhToan] ([IdThanhToan], [IdHopDong], [SoTien], [dtNgayThanhToanTu], [dtNgayThanhToanDen], [cbPhanLoai], [IdPhuLuc]) VALUES (2, 1, 5000000, CAST(N'2026-07-01T00:00:00.000' AS DateTime), CAST(N'2026-07-31T00:00:00.000' AS DateTime), 1, 7)
INSERT [dbo].[C_ThanhToan] ([IdThanhToan], [IdHopDong], [SoTien], [dtNgayThanhToanTu], [dtNgayThanhToanDen], [cbPhanLoai], [IdPhuLuc]) VALUES (3, 1, 0, CAST(N'2026-02-01T00:00:00.000' AS DateTime), CAST(N'2026-02-28T00:00:00.000' AS DateTime), 0, NULL)
INSERT [dbo].[C_ThanhToan] ([IdThanhToan], [IdHopDong], [SoTien], [dtNgayThanhToanTu], [dtNgayThanhToanDen], [cbPhanLoai], [IdPhuLuc]) VALUES (4, 2, 100, CAST(N'2026-02-01T00:00:00.000' AS DateTime), CAST(N'2026-02-28T00:00:00.000' AS DateTime), 0, NULL)
`;
  it('plans periods, links appendix, skips zero and deleted contracts', () => {
    const p = planLegacyReceivables(parseInserts(S));
    expect(p.items).toEqual([
      expect.objectContaining({
        legacyId: 1,
        amendmentSignedOn: null,
        periodFrom: '2026-01-01',
        amount: 27000000,
      }),
      expect.objectContaining({ legacyId: 2, amendmentSignedOn: '2026-07-01', amendmentLabel: 'PL01' }),
    ]);
    expect(p.skipped).toHaveLength(2);
  });
});
