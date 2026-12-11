import ExcelJS from 'exceljs';

export const DOW_VN = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const HEADER_CODE = 'Mã NV';

export function daysOfMonth(month: string): string[] {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

export interface MonthSheetRow {
  code: string;
  fullName: string;
  /** workDate -> mã ca, nhiều ca trong ngày nối bằng dấu phẩy. */
  cells: Record<string, string>;
}
export interface ShiftInfo {
  code: string;
  name: string;
  startTime: string;
  endTime: string;
}

export async function buildMonthWorkbook(p: {
  siteName: string;
  month: string;
  rows: MonthSheetRow[];
  shifts: ShiftInfo[];
}): Promise<Buffer> {
  const days = daysOfMonth(p.month);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Lịch ca', { views: [{ state: 'frozen', xSplit: 2, ySplit: 5 }] });
  ws.getCell('A1').value = `Lịch phân ca tháng ${p.month.split('-').reverse().join('/')}`;
  ws.getCell('A1').font = { bold: true, size: 14 };
  ws.getCell('A2').value = `Mục tiêu: ${p.siteName}`;
  ws.getCell('A3').value =
    'Mỗi ô là mã ca (xem sheet "Mã ca"); nhiều ca trong ngày cách nhau bằng dấu phẩy; để trống là không xếp ca. Chỉ ngày từ hôm nay trở đi được áp dụng khi nhập lại.';
  ws.getCell('A3').font = { italic: true, color: { argb: 'FF666666' } };
  const dow = ws.getRow(4);
  const head = ws.getRow(5);
  dow.getCell(1).value = '';
  head.getCell(1).value = HEADER_CODE;
  head.getCell(2).value = 'Họ tên';
  days.forEach((d, i) => {
    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
    const c4 = dow.getCell(3 + i);
    c4.value = DOW_VN[wd];
    c4.alignment = { horizontal: 'center' };
    const c5 = head.getCell(3 + i);
    c5.value = i + 1;
    c5.alignment = { horizontal: 'center' };
    if (wd === 0 || wd === 6) {
      c4.font = { color: { argb: 'FFC0392B' } };
      c5.font = { bold: true, color: { argb: 'FFC0392B' } };
    }
  });
  head.font = { bold: true };
  head.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEFEF' } };
    c.border = { bottom: { style: 'thin' } };
  });
  ws.getColumn(1).width = 12;
  ws.getColumn(2).width = 28;
  for (let i = 0; i < days.length; i++) ws.getColumn(3 + i).width = 6;
  for (const r of p.rows) {
    const row = ws.addRow([r.code, r.fullName]);
    days.forEach((d, i) => {
      const c = row.getCell(3 + i);
      c.value = r.cells[d] ?? null;
      c.alignment = { horizontal: 'center' };
    });
  }
  const sh = wb.addWorksheet('Mã ca');
  sh.addRow(['Mã ca', 'Tên ca', 'Giờ vào', 'Giờ ra']).font = { bold: true };
  for (const s of p.shifts) sh.addRow([s.code, s.name, s.startTime, s.endTime]);
  sh.columns = [{ width: 12 }, { width: 28 }, { width: 10 }, { width: 10 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export interface ParsedMonthRow {
  row: number;
  code: string;
  /** workDate -> các mã ca (đã viết hoa, bỏ trùng). */
  cells: Map<string, string[]>;
}
export interface ParseIssue {
  row: number;
  column?: string;
  message: string;
}

const text = (v: ExcelJS.CellValue): string => {
  if (v == null) return '';
  if (typeof v === 'object') {
    if ('result' in v) return text(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if (v instanceof Date) return '';
    return '';
  }
  return String(v).trim();
};

const EMPTY = new Set(['', '-', 'OFF', 'NGHI', 'NGHỈ']);

/** Đọc sheet đầu tiên: tìm dòng tiêu đề có "Mã NV" ở cột A, các cột sau có số 1..31 là ngày trong tháng. */
export async function parseMonthWorkbook(
  buf: Buffer,
  month: string,
): Promise<{ rows: ParsedMonthRow[]; issues: ParseIssue[] }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    return { rows: [], issues: [{ row: 0, message: 'Không đọc được file; cần file .xlsx' }] };
  }
  const ws = wb.worksheets[0];
  if (!ws) return { rows: [], issues: [{ row: 0, message: 'File không có sheet nào' }] };
  let headRow = 0;
  for (let r = 1; r <= Math.min(ws.rowCount, 20); r++) {
    if (text(ws.getRow(r).getCell(1).value).toLowerCase() === HEADER_CODE.toLowerCase()) {
      headRow = r;
      break;
    }
  }
  if (!headRow)
    return {
      rows: [],
      issues: [{ row: 0, message: `Không thấy dòng tiêu đề (cột A là "${HEADER_CODE}")` }],
    };
  const maxDay = daysOfMonth(month).length;
  const dayCols = new Map<number, string>();
  ws.getRow(headRow).eachCell((c, col) => {
    if (col < 3) return;
    const n = Number(text(c.value));
    if (Number.isInteger(n) && n >= 1 && n <= maxDay)
      dayCols.set(col, `${month}-${String(n).padStart(2, '0')}`);
  });
  if (dayCols.size === 0)
    return { rows: [], issues: [{ row: headRow, message: 'Dòng tiêu đề không có cột ngày (1, 2, 3…)' }] };
  const rows: ParsedMonthRow[] = [];
  const issues: ParseIssue[] = [];
  for (let r = headRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const code = text(row.getCell(1).value);
    if (!code) {
      if ([...dayCols.keys()].some((c) => text(row.getCell(c).value)))
        issues.push({ row: r, column: 'A', message: 'Dòng có ca nhưng thiếu mã nhân viên' });
      continue;
    }
    const cells = new Map<string, string[]>();
    for (const [col, date] of dayCols) {
      const raw = text(row.getCell(col).value);
      if (EMPTY.has(raw.toUpperCase())) continue;
      cells.set(date, [
        ...new Set(
          raw
            .toUpperCase()
            .split(/[\s,;/+]+/)
            .filter(Boolean),
        ),
      ]);
    }
    rows.push({ row: r, code, cells });
  }
  return { rows, issues };
}
