import ExcelJS from 'exceljs';
import { COST_GROUP_LABEL, type CostGroups } from '@bvsv/shared';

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
