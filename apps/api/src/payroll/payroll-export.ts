import ExcelJS from 'exceljs';
import { COST_GROUP_LABEL, DEDUCTION_ITEMS, type CostGroups } from '@bvsv/shared';
import type { PayrollSheetService } from './payroll-sheet.service.js';

export interface ExportLine {
  unit: string;
  code: string;
  name: string;
  basis: string;
  rateAmount: number;
  workDays: number;
  workedHours: number;
  nightHours: number;
  holidayExtraHours: number;
  basePay: number;
  overtimePay: number;
  nightPay: number;
  holidayPay: number;
  allowance: number;
  gross: number;
  employeeInsurance: number;
  deduction: number;
  deductionNote: string | null;
  net: number;
  employerInsurance: number;
  status: string;
  note: string;
}
export interface ExportSite {
  siteCode: string;
  siteName: string;
  customerName: string;
  revenue: number;
  costs: CostGroups;
  cost: number;
  profit: number;
  margin: number | null;
}

const MONEY = '#,##0';
const head = (ws: ExcelJS.Worksheet) => {
  const r = ws.getRow(1);
  r.font = { bold: true };
  r.alignment = { vertical: 'middle', wrapText: true };
  r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE9A8' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
};

/** Dữ liệu tính lương cho kế toán: một dòng một nhân viên (kèm trạng thái duyệt), và chi phí theo mục tiêu. */
export async function payrollToXlsx(
  month: string,
  lines: ExportLine[],
  sites: ExportSite[],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Bảng lương');
  ws.columns = [
    { header: 'Đơn vị', key: 'unit', width: 22 },
    { header: 'Mã NV', key: 'code', width: 16 },
    { header: 'Họ tên', key: 'name', width: 28 },
    { header: 'Hình thức', key: 'basis', width: 10 },
    { header: 'Mức lương', key: 'rateAmount', width: 14, style: { numFmt: MONEY } },
    { header: 'Ngày công', key: 'workDays', width: 10 },
    { header: 'Giờ công', key: 'workedHours', width: 10 },
    { header: 'Giờ đêm', key: 'nightHours', width: 10 },
    { header: 'Giờ lễ (phần cộng)', key: 'holidayExtraHours', width: 12 },
    { header: 'Lương cơ bản', key: 'basePay', width: 14, style: { numFmt: MONEY } },
    { header: 'Làm thêm', key: 'overtimePay', width: 14, style: { numFmt: MONEY } },
    { header: 'Phụ cấp đêm', key: 'nightPay', width: 14, style: { numFmt: MONEY } },
    { header: 'Phụ cấp lễ', key: 'holidayPay', width: 14, style: { numFmt: MONEY } },
    { header: 'Phụ cấp khác', key: 'allowance', width: 14, style: { numFmt: MONEY } },
    { header: 'Tổng thu nhập', key: 'gross', width: 15, style: { numFmt: MONEY } },
    { header: 'BH người lao động', key: 'employeeInsurance', width: 15, style: { numFmt: MONEY } },
    { header: 'Khoản trừ', key: 'deduction', width: 13, style: { numFmt: MONEY } },
    { header: 'Ghi chú khoản trừ', key: 'deductionNote', width: 24 },
    { header: 'Thực nhận (ước tính)', key: 'net', width: 16, style: { numFmt: MONEY } },
    { header: 'BH doanh nghiệp', key: 'employerInsurance', width: 15, style: { numFmt: MONEY } },
    { header: 'Trạng thái', key: 'status', width: 12 },
    { header: 'Cảnh báo', key: 'note', width: 30 },
  ];
  head(ws);
  for (const l of lines) ws.addRow(l);
  if (lines.length) {
    const t = ws.addRow({ unit: 'Tổng', name: `${lines.length} nhân viên` });
    t.font = { bold: true };
    for (const c of [
      'basePay',
      'overtimePay',
      'nightPay',
      'holidayPay',
      'allowance',
      'gross',
      'employeeInsurance',
      'deduction',
      'net',
      'employerInsurance',
    ] as const)
      t.getCell(c).value = lines.reduce((n, l) => n + l[c], 0);
  }

  const cs = wb.addWorksheet('Chi phí theo mục tiêu');
  const groups = Object.keys(COST_GROUP_LABEL) as (keyof CostGroups)[];
  cs.columns = [
    { header: 'Mã mục tiêu', key: 'siteCode', width: 14 },
    { header: 'Mục tiêu', key: 'siteName', width: 30 },
    { header: 'Khách hàng', key: 'customerName', width: 26 },
    { header: 'Doanh thu (chưa VAT)', key: 'revenue', width: 18, style: { numFmt: MONEY } },
    ...groups.map((g) => ({ header: COST_GROUP_LABEL[g], key: g, width: 16, style: { numFmt: MONEY } })),
    { header: 'Tổng chi phí', key: 'cost', width: 16, style: { numFmt: MONEY } },
    { header: 'Lợi nhuận', key: 'profit', width: 16, style: { numFmt: MONEY } },
    { header: 'Biên lợi nhuận', key: 'margin', width: 12, style: { numFmt: '0.0%' } },
  ];
  head(cs);
  for (const s of sites) cs.addRow({ ...s, ...s.costs });
  wb.title = `Dữ liệu tính lương ${month}`;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------------------------------------------------------------------------
// Bảng lương theo mẫu kế toán (C7)
// ---------------------------------------------------------------------------
type SheetData = Awaited<ReturnType<PayrollSheetService['exportData']>>;

/**
 * Bảng lương một tháng theo cột của mẫu kế toán, chia đoạn theo mục tiêu có dòng "Tổng cộng", và trang "Kế hoạch chi lương"
 * (đơn vị chi × kênh chi: số lượt, tiền, phí chuyển). Có CCCD và số tài khoản: chỉ giao cho người có quyền ghi lương.
 */
export async function payrollSheetToXlsx(d: SheetData): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Bảng lương');
  const unitCode = new Map(d.units.map((u) => [u.id, u.code]));
  const chCode = new Map(d.channels.map((c) => [c.id, c.code]));
  const money = (key: string, header: string) => ({ header, key, width: 14, style: { numFmt: MONEY } });
  ws.columns = [
    { header: 'STT', key: 'stt', width: 6 },
    { header: 'CCCD', key: 'cccd', width: 15, style: { numFmt: '@' } },
    { header: 'Số tài khoản', key: 'account', width: 18, style: { numFmt: '@' } },
    { header: 'Ngân hàng', key: 'bankName', width: 14 },
    { header: 'Mã NV', key: 'employeeCode', width: 14 },
    { header: 'Họ và tên', key: 'employeeName', width: 26 },
    { header: 'Mục tiêu', key: 'siteName', width: 28 },
    { header: 'Giờ làm', key: 'workedHours', width: 9 },
    money('basePay', 'Lương chính'),
    money('overtimePay', 'Lương tăng cường'),
    money('extra', 'Đêm, lễ'),
    money('allowance', 'Phụ cấp'),
    money('extraPay', 'Khác'),
    money('gross', 'Tổng thu nhập'),
    money('employeeInsurance', 'Đóng BHXH'),
    ...DEDUCTION_ITEMS.map((x) => money(x.key, x.label)),
    money('net', 'Còn lại'),
    money('payAmount', 'Tiền chuyển (làm tròn nghìn)'),
    { header: 'Đơn vị chi', key: 'unit', width: 12 },
    { header: 'Kênh chi', key: 'channel', width: 10 },
    { header: 'Cảnh báo', key: 'warn', width: 28 },
  ];
  head(ws);
  ws.getRow(1).height = 32;
  const sumKeys = [
    'basePay',
    'overtimePay',
    'extra',
    'allowance',
    'extraPay',
    'gross',
    'employeeInsurance',
    ...DEDUCTION_ITEMS.map((x) => x.key),
    'net',
    'payAmount',
  ];
  const rowOf = (r: SheetData['rows'][number], stt: number) => ({
    stt,
    cccd: r.cccd,
    account: r.account,
    bankName: r.bankName ?? '',
    employeeCode: r.employeeCode,
    employeeName: r.employeeName,
    siteName: r.siteName ?? '',
    workedHours: r.workedHours,
    basePay: r.basePay,
    overtimePay: r.overtimePay,
    extra: r.nightPay + r.holidayPay,
    allowance: r.allowance,
    extraPay: r.extraPay,
    gross: r.gross,
    employeeInsurance: r.employeeInsurance,
    ...Object.fromEntries(DEDUCTION_ITEMS.map((x) => [x.key, r.deductionItems[x.key] ?? 0])),
    net: r.net,
    payAmount: r.payAmount,
    unit: r.payUnitId ? (unitCode.get(r.payUnitId) ?? '') : '',
    channel: r.payChannelId ? (chCode.get(r.payChannelId) ?? '') : '',
    warn: r.warnings.join('; '),
  });
  const totalRow = (label: string, part: SheetData['rows']) => {
    const sums: Record<string, number> = {};
    for (const k of sumKeys)
      sums[k] = part.reduce((n, r) => {
        const v = rowOf(r, 0) as unknown as Record<string, number>;
        return n + (v[k] ?? 0);
      }, 0);
    const t = ws.addRow({
      employeeName: label,
      workedHours: part.reduce((n, r) => n + r.workedHours, 0),
      ...sums,
    });
    t.font = { bold: true };
    t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEFEF' } };
  };
  let stt = 0;
  let group: SheetData['rows'] = [];
  let key = '';
  const flush = () => {
    if (group.length) totalRow(`Tổng cộng ${group[0]?.siteName ?? '(chưa có mục tiêu)'}`, group);
    group = [];
  };
  for (const r of d.rows) {
    const k = `${r.orgUnitId}|${r.siteName ?? ''}`;
    if (k !== key) {
      flush();
      key = k;
    }
    stt += 1;
    ws.addRow(rowOf(r, stt));
    group.push(r);
  }
  flush();
  if (d.rows.length) totalRow('TỔNG TOÀN BẢNG', d.rows);

  // Kế hoạch chi lương: đơn vị chi × kênh chi.
  const kh = wb.addWorksheet('KH chi lương');
  kh.columns = [
    { header: 'Đơn vị chi', key: 'unit', width: 28 },
    { header: 'Kênh chi', key: 'channel', width: 12 },
    { header: 'Số lượt chuyển', key: 'transfers', width: 14 },
    { header: 'Số tiền', key: 'amount', width: 18, style: { numFmt: MONEY } },
    { header: 'Phí chuyển', key: 'fee', width: 14, style: { numFmt: MONEY } },
  ];
  head(kh);
  for (const g of d.plan.groups)
    kh.addRow({
      unit: g.payUnitName,
      channel: g.payChannelCode,
      transfers: g.transfers,
      amount: g.amount,
      fee: g.fee,
    });
  const t = kh.addRow({
    unit: 'Tổng',
    transfers: d.plan.totals.transfers,
    amount: d.plan.totals.amount,
    fee: d.plan.totals.fee,
  });
  t.font = { bold: true };
  wb.title = `Bảng lương ${d.month}`;
  return Buffer.from(await wb.xlsx.writeBuffer());
}
