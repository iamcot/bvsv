import ExcelJS from 'exceljs';

/** Báo cáo dạng bảng chung cho nhóm "Báo cáo & thống kê" của đề án (D6): cùng một khuôn để lọc, so sánh kỳ, xuất Excel/in PDF. */
export type ColType = 'text' | 'int' | 'dec' | 'pct';
export interface TableColumn {
  key: string;
  label: string;
  type: ColType;
  /** Cột số được so sánh với kỳ trước (thêm `<key>Prev` vào dòng). */
  compare?: boolean;
  /** Cột được cộng ở dòng tổng. */
  sum?: boolean;
}
export type Cell = string | number | null;
export interface TableRow {
  key: string;
  [k: string]: Cell;
}
/** Kết quả của một kỳ, trước khi ghép so sánh. */
export interface TableBody {
  rows: TableRow[];
}
export interface TableResult {
  type: string;
  title: string;
  note?: string;
  from: string;
  to: string;
  compare: { from: string; to: string } | null;
  columns: TableColumn[];
  rows: TableRow[];
  totals: Record<string, number | null>;
}

export const dayStr = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const utc = (s: string) => Date.parse(`${s}T00:00:00Z`);
export const addDay = (s: string, n: number) => dayStr(utc(s) + n * 86400_000);
export const daysIn = (from: string, to: string) => Math.round((utc(to) - utc(from)) / 86400_000) + 1;

/** Kỳ liền trước, dài bằng kỳ đang xem. */
export function previousRange(from: string, to: string): { from: string; to: string } {
  const n = daysIn(from, to);
  const pTo = addDay(from, -1);
  return { from: addDay(pTo, -(n - 1)), to: pTo };
}

/** Các ngày (YYYY-MM-DD) của khoảng, kèm thứ ISO (1 = Thứ Hai … 7 = Chủ nhật). */
export function eachDay(from: string, to: string): { date: string; weekday: number }[] {
  const out: { date: string; weekday: number }[] = [];
  for (let d = from; d <= to; d = addDay(d, 1))
    out.push({ date: d, weekday: ((new Date(utc(d)).getUTCDay() + 6) % 7) + 1 });
  return out;
}

/** Ghép kỳ trước vào kỳ này theo `key`; dòng chỉ có ở một kỳ vẫn được giữ (kỳ kia = 0). */
export function mergeCompare(columns: TableColumn[], cur: TableRow[], prev: TableRow[]): TableRow[] {
  const cmp = columns.filter((c) => c.compare);
  const prevMap = new Map(prev.map((r) => [r.key, r]));
  const rows: TableRow[] = cur.map((r) => {
    const p = prevMap.get(r.key);
    const out: TableRow = { ...r };
    for (const c of cmp) out[`${c.key}Prev`] = Number(p?.[c.key] ?? 0);
    return out;
  });
  const seen = new Set(cur.map((r) => r.key));
  for (const p of prev) {
    if (seen.has(p.key)) continue;
    const out: TableRow = { key: p.key };
    for (const c of columns) out[c.key] = c.type === 'text' ? ((p[c.key] as string | null) ?? null) : 0;
    for (const c of cmp) out[`${c.key}Prev`] = Number(p[c.key] ?? 0);
    rows.push(out);
  }
  return rows;
}

export function totalsOf(columns: TableColumn[], rows: TableRow[]): Record<string, number | null> {
  const t: Record<string, number | null> = {};
  for (const c of columns) {
    if (!c.sum) continue;
    t[c.key] = Math.round(rows.reduce((s, r) => s + Number(r[c.key] ?? 0), 0) * 100) / 100;
    if (c.compare)
      t[`${c.key}Prev`] =
        Math.round(rows.reduce((s, r) => s + Number(r[`${c.key}Prev`] ?? 0), 0) * 100) / 100;
  }
  return t;
}

export const round1 = (n: number) => Math.round(n * 10) / 10;
export const pct = (num: number, den: number) => (den > 0 ? round1((num / den) * 100) : null);

const fmtDate = (v: string) => `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;

export async function tableToXlsx(r: TableResult): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(r.title.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
  ws.addRow([r.title]).font = { bold: true, size: 14 };
  ws.addRow([`Kỳ báo cáo: ${fmtDate(r.from)} – ${fmtDate(r.to)}`]);
  if (r.compare) ws.addRow([`So với kỳ trước: ${fmtDate(r.compare.from)} – ${fmtDate(r.compare.to)}`]);
  if (r.note) ws.addRow([r.note]);
  ws.addRow([]);
  const heads: { label: string; col: TableColumn; prev: boolean }[] = [];
  for (const c of r.columns) {
    heads.push({ label: c.label, col: c, prev: false });
    if (r.compare && c.compare) heads.push({ label: `${c.label} (kỳ trước)`, col: c, prev: true });
  }
  const head = ws.addRow(heads.map((h) => h.label));
  head.font = { bold: true };
  head.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF3C4' } };
  });
  const fmt = (c: TableColumn) =>
    c.type === 'int' ? '#,##0' : c.type === 'dec' || c.type === 'pct' ? '#,##0.0' : undefined;
  const put = (vals: (Cell | undefined)[], bold = false) => {
    const row = ws.addRow(vals.map((v) => v ?? null));
    heads.forEach((h, i) => {
      const f = fmt(h.col);
      if (f) row.getCell(i + 1).numFmt = f;
    });
    if (bold) row.font = { bold: true };
  };
  for (const row of r.rows)
    put(heads.map((h) => (h.prev ? (row[`${h.col.key}Prev`] ?? null) : (row[h.col.key] ?? null))));
  if (Object.keys(r.totals).length)
    put(
      heads.map((h, i) =>
        i === 0 ? 'Tổng cộng' : ((h.prev ? r.totals[`${h.col.key}Prev`] : r.totals[h.col.key]) ?? null),
      ),
      true,
    );
  heads.forEach((h, i) => {
    ws.getColumn(i + 1).width = Math.max(12, Math.min(40, h.label.length + 4));
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
