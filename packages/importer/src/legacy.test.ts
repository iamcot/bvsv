import { describe, expect, it } from 'vitest';
import { decodeScript, parseInserts } from './legacy-sql.js';
import { planFromScript, serviceHours, serviceSchedule } from './legacy-contracts.js';

// Dữ liệu giả, dựng theo định dạng "Generate Scripts" của SSMS.
const SCRIPT = `
INSERT [dbo].[list_HangHoa] ([IdHangHoa], [MaHangHoa], [TenHangHoa], [DonViTinh], [cbNhomHang], [DonGia], [GhiChu], [isTangCuong], [IdDonVi]) VALUES (8, N'VT1201', N'12/24 Tất cả các ngày (TSCN)', NULL, NULL, NULL, NULL, NULL, 1)
INSERT [dbo].[list_HangHoa] ([IdHangHoa], [MaHangHoa], [TenHangHoa], [DonViTinh], [cbNhomHang], [DonGia], [GhiChu], [isTangCuong], [IdDonVi]) VALUES (12, N'VT12HC', N'12/24h (T2-T6, nghỉ T7 & CN)', NULL, NULL, NULL, NULL, NULL, 1)
INSERT [dbo].[C_KhachHang] ([IdKhachHang], [MaDoiTac], [TenKhachHang], [DiaChi], [shortName], [IsDetele]) VALUES (1, N'', N'NGÂN HÀNG THƯƠNG MẠI CỔ PHẦN CÔNG THƯƠNG VIỆT NAM - CHI NHÁNH A''B', N'1 Phố X, (Q1)', N'VietinBank', NULL)
INSERT [dbo].[C_KhachHangMucTieu] ([IdMucTieu], [IdKhachHang], [TenMucTieu], [DiaChi], [isLock]) VALUES (10, 1, N'Trụ sở chi nhánh', N'1 Phố X', 0)
INSERT [dbo].[C_KhachHangMucTieu] ([IdMucTieu], [IdKhachHang], [TenMucTieu], [DiaChi], [isLock]) VALUES (11, 1, N'PGD B', N'2 Phố Y', 0)
INSERT [dbo].[C_HopDong] ([IdHopDong], [SoHopDong], [IdKhachHang], [dtNgayKy], [dtNgayHetHan], [HoaHong], [ThueVAT], [IsDelete]) VALUES (1, N'HD-1/2026', 1, CAST(N'2026-01-01T00:00:00.000' AS DateTime), CAST(N'2026-06-30T00:00:00.000' AS DateTime), 5000000, 8, NULL)
INSERT [dbo].[C_HopDong] ([IdHopDong], [SoHopDong], [IdKhachHang], [dtNgayKy], [dtNgayHetHan], [HoaHong], [ThueVAT], [IsDelete]) VALUES (2, N'HD-XOA', 1, CAST(N'2026-01-01T00:00:00.000' AS DateTime), CAST(N'2026-06-30T00:00:00.000' AS DateTime), 0, 8, 1)
INSERT [dbo].[C_ChiTietHopDong] ([IdChiTietHD], [IdHopDong], [IdHangHoa], [IdMucTieu], [SoLuong], [DonGia], [GhiChu]) VALUES (1, 1, 8, 10, 2, 10000000, N'ghi; chú')
INSERT [dbo].[C_ChiTietHopDong] ([IdChiTietHD], [IdHopDong], [IdHangHoa], [IdMucTieu], [SoLuong], [DonGia], [GhiChu]) VALUES (2, 1, 12, NULL, 1, 7000000, N'')
INSERT [dbo].[C_PhuLuc] ([IdPhuLuc], [IdHopDong], [SoPhuLuc], [IdHangHoa], [IdMucTieu], [SoLuong], [GiaTri], [dtNgayKy], [dtNgayHetHan]) VALUES (1, 1, N'PL01', 8, 10, 2, 10000000, CAST(N'2026-07-01T00:00:00.000' AS DateTime), CAST(N'2026-12-31T00:00:00.000' AS DateTime))
INSERT [dbo].[C_PhuLuc] ([IdPhuLuc], [IdHopDong], [SoPhuLuc], [IdHangHoa], [IdMucTieu], [SoLuong], [GiaTri], [dtNgayKy], [dtNgayHetHan]) VALUES (2, 1, N'', 8, 11, -1, 10000000, CAST(N'2026-09-01T00:00:00.000' AS DateTime), CAST(N'2026-12-31T00:00:00.000' AS DateTime))
INSERT [dbo].[C_ThanhToan] ([IdThanhToan], [IdHopDong], [SoTien], [dtNgayThanhToanTu], [dtNgayThanhToanDen]) VALUES (1, 1, 27000000, CAST(N'2026-01-01T00:00:00.000' AS DateTime), CAST(N'2026-01-31T00:00:00.000' AS DateTime))
`;

describe('legacy SQL script', () => {
  it('decodes UTF-16 LE with BOM and UTF-8', () => {
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('INSERT Ư', 'utf16le')]);
    expect(decodeScript(utf16)).toBe('INSERT Ư');
    expect(decodeScript(Buffer.from('xin chào', 'utf8'))).toBe('xin chào');
  });

  it('parses strings with quotes, commas, CAST dates and NULL', () => {
    const t = parseInserts(SCRIPT);
    expect(t.C_KhachHang?.[0]?.TenKhachHang).toContain("A'B");
    expect(t.C_KhachHang?.[0]?.DiaChi).toBe('1 Phố X, (Q1)');
    expect(t.C_HopDong?.[0]).toMatchObject({ dtNgayKy: '2026-01-01T00:00:00.000', IsDelete: null });
    expect(t.C_ChiTietHopDong?.[0]?.GhiChu).toBe('ghi; chú');
    expect(parseInserts(SCRIPT, new Set(['C_ThanhToan']))).toEqual({ C_ThanhToan: [expect.any(Object)] });
  });

  it('derives hours and schedule from the service name', () => {
    expect(serviceHours('12/24 Tất cả các ngày')).toBe(12);
    expect(serviceHours('36/48 tất cả')).toBe(36);
    expect(serviceHours('Cung cấp dịch vụ vệ sinh')).toBe(8);
    expect(serviceSchedule('12/24h (T2-T6, nghỉ T7)')).toBe('workdays');
    expect(serviceSchedule('24/24 Tất cả các ngày')).toBe('all_days');
  });
});

describe('planLegacy', () => {
  const plan = planFromScript(SCRIPT, { today: '2026-12-12' });
  const c = plan.contracts[0]!;

  it('skips deleted contracts and groups customers by bank', () => {
    expect(plan.contracts).toHaveLength(1);
    expect(plan.skipped).toContainEqual({ what: 'hợp đồng đã xóa trong app cũ', count: 1 });
    expect(plan.customers).toEqual([
      { code: 'he-thong-vietinbank', name: expect.stringContaining('VietinBank') },
    ]);
    expect(plan.branches[0]).toMatchObject({ code: 'KH1', kind: 'branch' });
  });

  it('keeps base lines and turns each appendix period into an amendment, extending the end date', () => {
    expect(c.endDate).toBe('2026-12-31');
    expect(c.status).toBe('active');
    expect(c.amendments.map((a) => [a.number, a.kind, a.newEndDate])).toEqual([
      ['PL01', 'extend', '2026-12-31'],
      ['PL-2026-09', 'change_quantity', null],
    ]);
    const base = c.lines.filter((l) => !l.amendmentKey);
    expect(base.map((l) => [l.fromDate, l.toDate, l.quantity])).toEqual([
      ['2026-01-01', '2026-06-30', 2],
      ['2026-01-01', '2026-06-30', 1],
    ]);
    expect(c.lines.find((l) => l.quantity < 0)?.note).toContain('Giảm quân số');
    expect(c.note).toContain('Hoa hồng');
  });

  it('puts lines without a target on a placeholder site when the branch has several targets', () => {
    expect(c.lines.find((l) => l.serviceCode === 'VT12HC')?.siteCode).toBe('MT-KH1-CHUAGAN');
    expect(plan.sites.map((s) => s.code)).toContain('MT-KH1-CHUAGAN');
  });

  it('marks expired contracts and reports no payment mismatch when the schedule agrees', () => {
    expect(planFromScript(SCRIPT, { today: '2027-02-01' }).contracts[0]?.status).toBe('expired');
    expect(plan.paymentMismatch).toEqual([]);
  });
});
