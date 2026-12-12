import { daysBetween } from './contracts.js';

/**
 * Luật phải thu theo tháng (C5, D26). Hàm thuần, ngày là chuỗi `YYYY-MM-DD` (ngày VN).
 * Hợp đồng chưa lưu hạn thanh toán nên hạn mặc định = hết kỳ + 30 ngày (có thể đổi bằng tham số khi gọi).
 */
export const DEFAULT_DUE_DAYS = 30;

/** Mốc nhắc nợ: số ngày quá hạn. Mỗi mốc nhắc một lần cho mỗi khoản phải thu. */
export const OVERDUE_MILESTONES = [1, 30, 60, 90] as const;

export type AgingBucket = 'notDue' | 'd1_30' | 'd31_60' | 'd61_90' | 'd90plus';
export const AGING_BUCKETS: AgingBucket[] = ['notDue', 'd1_30', 'd31_60', 'd61_90', 'd90plus'];
export const AGING_LABEL: Record<AgingBucket, string> = {
  notDue: 'Chưa đến hạn',
  d1_30: 'Quá hạn 1–30 ngày',
  d31_60: 'Quá hạn 31–60 ngày',
  d61_90: 'Quá hạn 61–90 ngày',
  d90plus: 'Quá hạn trên 90 ngày',
};

/** Ngày đến hạn = ngày cuối kỳ + `dueDays`. */
export function receivableDueDate(periodTo: string, dueDays = DEFAULT_DUE_DAYS): string {
  const t =
    Date.UTC(+periodTo.slice(0, 4), +periodTo.slice(5, 7) - 1, +periodTo.slice(8, 10)) + dueDays * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Số ngày quá hạn tại `today` (≤ 0 = chưa đến hạn). */
export const overdueDays = (due: string, today: string): number => daysBetween(due, today);

export function agingBucket(days: number): AgingBucket {
  if (days <= 0) return 'notDue';
  if (days <= 30) return 'd1_30';
  if (days <= 60) return 'd31_60';
  if (days <= 90) return 'd61_90';
  return 'd90plus';
}

/** Mốc nhắc nợ cao nhất đã tới mà chưa báo; null nếu chưa có hoặc đã báo hết. */
export function dueOverdueMilestone(days: number, done: readonly number[]): number | null {
  const reached = OVERDUE_MILESTONES.filter((m) => days >= m);
  const top = reached[reached.length - 1];
  return top != null && !done.includes(top) ? top : null;
}
