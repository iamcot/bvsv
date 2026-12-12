import ExcelJS from 'exceljs';

export interface ExportColumn<T> {
  header: string;
  width?: number;
  value: (row: T) => string | number | boolean | Date | null | undefined;
}

export interface ExportSheet {
  name: string;
  /** Có giá trị = file không có dữ liệu thật, chỉ là mẫu. */
  columns: { header: string; width?: number }[];
  rows: (string | number | boolean | Date | null)[][];
}

/** Dòng bắt đầu bằng = + - @ bị Excel hiểu là công thức; thêm dấu nháy đơn để ngăn chèn công thức từ dữ liệu nhập. */
export function safeCell(v: string | number | boolean | Date | null | undefined) {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(v)) return `'${v}`;
  return v;
}

export function buildSheet<T>(name: string, cols: ExportColumn<T>[], rows: T[]): ExportSheet {
  return {
    name,
    columns: cols.map((c) => ({ header: c.header, width: c.width })),
    rows: rows.map((r) => cols.map((c) => safeCell(c.value(r)))),
  };
}

export async function sheetsToXlsx(sheets: ExportSheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BVSV';
  wb.created = new Date();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = s.columns.map((c) => ({ header: c.header, width: c.width ?? 18 }));
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5C518' } };
    for (const r of s.rows) ws.addRow(r);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** yyyy-mm-dd (ngày thuần, lưu UTC 00:00). */
export const day = (d: Date | null | undefined): string | null => (d ? d.toISOString().slice(0, 10) : null);

/** Giờ Việt Nam dạng yyyy-mm-dd HH:mm. */
export const vnTime = (d: Date | null | undefined): string | null =>
  d ? new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 16).replace('T', ' ') : null;
