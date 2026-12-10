import { fold, parseIntCell, text } from './normalize.js';
import type { Issue } from './report.js';
import { findHeader, type SheetData } from './sheet.js';

export interface CustomerRow {
  row: number;
  name: string;
  plannedPosts?: number;
  plannedGuards?: number;
  officer?: string;
  note?: string;
}

const WANTED = {
  name: ['khach hang'],
  posts: ['s/l vi tri', 'so luong vi tri'],
  guards: ['s/l bao ve', 'so luong bao ve'],
  officer: ['can bo nghiep vu'],
  note: ['ghi chu'],
};

export function parseCustomers(sheets: SheetData[]): { rows: CustomerRow[]; issues: Issue[] } {
  const issues: Issue[] = [];
  const rows: CustomerRow[] = [];
  for (const sheet of sheets) {
    const header = findHeader(sheet, WANTED, ['name', 'guards']);
    if (!header) continue;
    const c = header.columns;
    for (const [rowNo, r] of [...sheet.rows.entries()].sort((a, b) => a[0] - b[0])) {
      if (rowNo <= header.headerRow) continue;
      const name = text(c.name ? r[c.name] : '');
      if (!name) continue;
      if (fold(name).startsWith('tong cong')) break;
      const entry: CustomerRow = { row: rowNo, name };
      const posts = parseIntCell(c.posts ? r[c.posts] : undefined);
      const guards = parseIntCell(c.guards ? r[c.guards] : undefined);
      if (posts.error)
        issues.push({
          sheet: sheet.name,
          row: rowNo,
          column: 'S/L vị trí',
          severity: 'warning',
          message: posts.error,
        });
      if (guards.error)
        issues.push({
          sheet: sheet.name,
          row: rowNo,
          column: 'S/L bảo vệ',
          severity: 'warning',
          message: guards.error,
        });
      for (const [label, p] of [
        ['S/L vị trí', posts],
        ['S/L bảo vệ', guards],
      ] as const) {
        if (p.value !== undefined && p.value < 0) {
          issues.push({
            sheet: sheet.name,
            row: rowNo,
            column: label,
            severity: 'warning',
            message: 'số lượng âm, bỏ qua',
          });
          p.value = undefined;
        }
      }
      if (posts.value !== undefined) entry.plannedPosts = posts.value;
      if (guards.value !== undefined) entry.plannedGuards = guards.value;
      const officer = text(c.officer ? r[c.officer] : '');
      if (officer) entry.officer = officer;
      const note = text(c.note ? r[c.note] : '');
      if (note) entry.note = note;
      rows.push(entry);
    }
    return { rows, issues };
  }
  return {
    rows,
    issues: [
      {
        sheet: '-',
        row: 0,
        severity: 'error',
        message: 'không tìm thấy bảng khách hàng (cần cột Khách hàng, S/L bảo vệ)',
      },
    ],
  };
}
