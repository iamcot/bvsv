import ExcelJS from 'exceljs';
import { fold, text } from './normalize.js';

export type Row = Record<string, unknown>;

export interface SheetData {
  name: string;
  /** Mỗi dòng là { A: giá trị, B: ... } theo chữ cột. Dòng trống bị bỏ. */
  rows: Map<number, Row>;
}

const MAX_COL = 40; // file mẫu khai báo hơn 16.000 cột trống; chỉ đọc 40 cột đầu cho nhanh và nhẹ

function colLetter(n: number): string {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

/** Đọc mọi sheet bằng chế độ streaming (chịu được file khai báo vùng dữ liệu rất lớn). */
export async function readWorkbook(path: string): Promise<SheetData[]> {
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(path, {
    sharedStrings: 'cache',
    hyperlinks: 'ignore',
    styles: 'ignore',
    worksheets: 'emit',
  });
  const sheets: SheetData[] = [];
  for await (const ws of reader) {
    const rows = new Map<number, Row>();
    for await (const row of ws) {
      const r: Row = {};
      let any = false;
      row.eachCell({ includeEmpty: false }, (cell, col) => {
        if (col > MAX_COL) return;
        const v = text(cell.value) === '' ? null : cell.value;
        if (v != null) {
          r[colLetter(col)] = cell.value;
          any = true;
        }
      });
      if (any) rows.set(row.number, r);
    }
    sheets.push({ name: (ws as unknown as { name?: string }).name ?? `sheet${sheets.length + 1}`, rows });
  }
  return sheets;
}

/**
 * Tìm dòng tiêu đề: dòng đầu tiên chứa đủ các tiêu đề cần có (so khớp không dấu, không phân biệt hoa thường).
 * Trả về map tên-logic → chữ cột, để file đổi thứ tự cột vẫn đọc đúng.
 */
export function findHeader(
  sheet: SheetData,
  wanted: Record<string, string[]>,
  required: string[],
): { headerRow: number; columns: Record<string, string> } | undefined {
  for (const [rowNo, row] of [...sheet.rows.entries()].sort((a, b) => a[0] - b[0])) {
    const folded = Object.entries(row).map(([col, v]) => [col, fold(v)] as const);
    const columns: Record<string, string> = {};
    for (const [key, aliases] of Object.entries(wanted)) {
      const hit = folded.find(([, f]) => aliases.some((a) => f === a || f.startsWith(`${a} `)));
      if (hit) columns[key] = hit[0];
    }
    if (required.every((k) => columns[k])) return { headerRow: rowNo, columns };
  }
  return undefined;
}
