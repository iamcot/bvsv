/** Kiểu và tiện ích hiển thị cho báo cáo tổng quan (`GET /reports/summary`). */

export type Metrics = {
  required: number;
  present: number;
  filled: number;
  rate: number | null;
  slots: number;
  shortSlots: number;
  pending: number;
  gapAlerts: number;
  gapMinutes: number;
  dispatches: number;
  staffRequests: number;
  workUnits: number;
  late: number;
  absent: number;
  leave: number;
  missing: number;
};

export type Summary = {
  from: string;
  to: string;
  today: string;
  totals: Metrics;
  byDay: (Metrics & { date: string })[];
  byBranch: (Metrics & { id: string; code: string; name: string; sites: number })[];
  bySite: (Metrics & { id: string; code: string; name: string; branchId: string; branchName: string })[];
  options: {
    units: { id: string; kind: string; code: string; name: string; parentId: string | null }[];
    sites: { id: string; code: string; name: string }[];
  };
};

export const MAX_REPORT_DAYS = 93;

const ymd = (d: Date) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
export const addDays = (s: string, n: number) => ymd(new Date(Date.parse(`${s}T00:00:00Z`) + n * 86400_000));
export const todayVN = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
export function monthRange(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return [`${month}-01`, ymd(new Date(Date.UTC(y, m, 0)))];
}
export const validRange = (from: string, to: string) =>
  from <= to &&
  (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400_000 < MAX_REPORT_DAYS;

export const fmtDate = (s: string) => s.split('-').reverse().join('/');
export const fmtNum = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
export const fmtPct = (r: number | null) =>
  r === null ? '–' : `${(r * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
export const fmtHours = (min: number) =>
  min < 60 ? `${min} phút` : `${Math.floor(min / 60)}g${String(min % 60).padStart(2, '0')}`;

/** Màu theo tỷ lệ đủ người: từ 95% xanh, 85–95% vàng, dưới 85% đỏ. */
export function rateTone(rate: number | null): { bar: string; text: string } {
  if (rate === null) return { bar: 'bg-slate-300', text: 'text-muted' };
  if (rate >= 0.95) return { bar: 'bg-green-600', text: 'text-green-700' };
  if (rate >= 0.85) return { bar: 'bg-amber-500', text: 'text-amber-700' };
  return { bar: 'bg-red-600', text: 'text-red-700' };
}
