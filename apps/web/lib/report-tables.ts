/** Kiểu dữ liệu và định dạng cho các báo cáo dạng bảng (D6), khớp `apps/api/src/reports/report-tables.ts`. */
export type TableColumn = {
  key: string;
  label: string;
  type: 'text' | 'int' | 'dec' | 'pct';
  compare?: boolean;
  sum?: boolean;
};
export type TableRow = { key: string } & Record<string, string | number | null>;
export type TableResult = {
  type: string;
  title: string;
  note?: string;
  from: string;
  to: string;
  compare: { from: string; to: string } | null;
  columns: TableColumn[];
  rows: TableRow[];
  totals: Record<string, number | null>;
};
export type Catalog = {
  reports: { type: string; title: string; group: string; description: string }[];
  comingSoon: { type: string; title: string; reason: string }[];
};

export function fmtCell(v: string | number | null | undefined, type: TableColumn['type']): string {
  if (v == null || v === '') return '—';
  if (type === 'text') return String(v);
  const n = Number(v);
  const s = n.toLocaleString('vi-VN', { maximumFractionDigits: type === 'int' ? 0 : 2 });
  return type === 'pct' ? `${s}%` : s;
}

/** Chênh so với kỳ trước, kèm dấu; cột phần trăm tính theo điểm phần trăm. */
export function fmtDelta(cur: number, prev: number, type: TableColumn['type']): string {
  const d = Math.round((cur - prev) * 100) / 100;
  if (d === 0) return '0';
  const s = fmtCell(Math.abs(d), type === 'pct' ? 'dec' : type);
  return `${d > 0 ? '+' : '−'}${s}${type === 'pct' ? ' đ' : ''}`;
}
