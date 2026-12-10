import { fold, text } from './normalize.js';
import type { Issue } from './report.js';
import { findHeader, type SheetData } from './sheet.js';

/** Một dòng sheet "Tổng hợp": hệ thống khách hàng (vd. một ngân hàng) – cán bộ nghiệp vụ – chi nhánh của khách. */
export interface SystemRow {
  row: number;
  system: string;
  officer: string;
  branchName: string;
}

const WANTED = {
  system: ['he thong'],
  officer: ['cbnv', 'can bo nghiep vu'],
  branch: ['chi nhanh'],
};

/** Đọc sheet "Tổng hợp" (nếu có). Không có sheet này thì trả về rỗng, không phải lỗi. */
export function parseSystems(sheets: SheetData[]): { rows: SystemRow[]; issues: Issue[] } {
  const rows: SystemRow[] = [];
  for (const sheet of sheets) {
    const header = findHeader(sheet, WANTED, ['system', 'branch']);
    if (!header) continue;
    const c = header.columns;
    for (const [rowNo, r] of [...sheet.rows.entries()].sort((a, b) => a[0] - b[0])) {
      if (rowNo <= header.headerRow) continue;
      const system = text(c.system ? r[c.system] : '');
      const branchName = text(c.branch ? r[c.branch] : '');
      if (!system || !branchName) continue; // dòng tổng
      rows.push({ row: rowNo, system, officer: text(c.officer ? r[c.officer] : ''), branchName });
    }
    return { rows, issues: [] };
  }
  return { rows, issues: [] };
}

/** Bảng tra: tên chi nhánh của khách (không dấu) → tên hệ thống. */
export function systemByBranch(rows: SystemRow[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of rows) m.set(fold(r.branchName), r.system);
  return m;
}
