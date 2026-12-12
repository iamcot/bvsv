/**
 * Nghiệm thu theo giờ (ADR 0002, C4). Hàm thuần, không đụng DB.
 * Giá trị một dòng = số vị trí × đơn giá tháng × (giờ thực tế ÷ giờ phải cung cấp của CẢ tháng).
 * Giờ thực tế là giờ vị trí có người (không cộng chồng ca; có q vị trí thì tối đa q người cùng lúc được tính),
 * lấy từ công đã khóa. Không trừ phạt trong biên bản: phạt do kế toán xử lý theo bộ hồ sơ phạt (khách trả lời 12/12/2026).
 */

const DAY_MS = 86_400_000;
const utcDay = (ymd: string): number => Date.parse(`${ymd}T00:00:00.000Z`);

/** Số ngày trong tháng `YYYY-MM`. */
export const daysInMonth = (month: string): number => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Thứ trong tuần 1 = Thứ Hai … 7 = Chủ nhật. */
export const isoWeekdayOf = (ymd: string): number => {
  const d = new Date(utcDay(ymd)).getUTCDay();
  return d === 0 ? 7 : d;
};

export type ServiceScheduleCode = 'all_days' | 'workdays';

/** Các ngày (YYYY-MM-DD) của tháng mà loại dịch vụ yêu cầu có người. `workdays` = Thứ Hai đến Thứ Sáu. */
export function scheduledDays(month: string, schedule: ServiceScheduleCode): string[] {
  const out: string[] = [];
  for (let d = 1; d <= daysInMonth(month); d++) {
    const ymd = `${month}-${String(d).padStart(2, '0')}`;
    if (schedule === 'all_days' || isoWeekdayOf(ymd) <= 5) out.push(ymd);
  }
  return out;
}

/** Ngày yêu cầu của một dòng trong tháng: giao của ngày theo lịch và khoảng hiệu lực [from, to] của dòng. */
export function lineScheduledDays(
  month: string,
  schedule: ServiceScheduleCode,
  span: { from: string; to: string } | null,
): string[] {
  const all = scheduledDays(month, schedule);
  return span ? all.filter((d) => d >= span.from && d <= span.to) : [];
}

export type Interval = readonly [startMs: number, endMs: number];

/**
 * Số phút có người của một vị trí: tích phân của min(số người đang có mặt, slots) theo thời gian,
 * chỉ trong `window` nếu có. Hai ca chồng nhau với slots = 1 không bị tính đôi.
 */
export function coverageMinutes(intervals: readonly Interval[], slots: number, window?: Interval): number {
  const events: [number, number][] = [];
  for (const [s0, e0] of intervals) {
    const s = window ? Math.max(s0, window[0]) : s0;
    const e = window ? Math.min(e0, window[1]) : e0;
    if (e > s) events.push([s, 1], [e, -1]);
  }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let count = 0;
  let last = 0;
  let total = 0;
  for (const [t, delta] of events) {
    if (count > 0) total += (t - last) * Math.min(count, slots);
    count += delta;
    last = t;
  }
  return Math.round(total / 60_000);
}

/** "HH:mm" → phút trong ngày. */
export const hhmm = (v: string): number => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));

/** Mốc thời gian địa phương (VN) của một ngày + giờ, tính bằng ms; `day` là YYYY-MM-DD. */
export const localMs = (day: string, minutes: number): number => utcDay(day) + minutes * 60_000;

/** Cửa sổ phải có người trong ngày `day`: theo ca (qua đêm kéo sang hôm sau) hoặc cả ngày 24 giờ. */
export function dayWindow(
  day: string,
  shift?: { startTime: string; endTime: string; crossesMidnight: boolean } | null,
): Interval {
  if (!shift) return [localMs(day, 0), localMs(day, 24 * 60)];
  const s = localMs(day, hhmm(shift.startTime));
  const e = localMs(day, hhmm(shift.endTime)) + (shift.crossesMidnight ? DAY_MS : 0);
  return [s, e];
}

export interface LineHours {
  /** Giờ phải cung cấp cả tháng nếu dòng hiệu lực trọn tháng (mẫu số). */
  requiredFullMonth: number;
  /** Giờ phải cung cấp trong các ngày dòng thật sự hiệu lực. */
  requiredActive: number;
  /** Giờ thực tế (đã giới hạn không vượt giờ phải cung cấp). */
  actual: number;
}

/** Giờ của một dòng. `actualMinutesByDay` = phút có người mỗi ngày, `hoursPerDay` của loại dịch vụ. */
export function lineHours(input: {
  month: string;
  schedule: ServiceScheduleCode;
  hoursPerDay: number;
  quantity: number;
  span: { from: string; to: string } | null;
  actualMinutesByDay: ReadonlyMap<string, number>;
}): LineHours {
  const perDay = input.hoursPerDay * input.quantity;
  const full = scheduledDays(input.month, input.schedule).length * perDay;
  const days = lineScheduledDays(input.month, input.schedule, input.span);
  let actualMin = 0;
  for (const d of days) actualMin += Math.min(input.actualMinutesByDay.get(d) ?? 0, perDay * 60);
  return {
    requiredFullMonth: full,
    requiredActive: days.length * perDay,
    actual: Math.round((actualMin / 60) * 100) / 100,
  };
}

/** Thành tiền (VND, làm tròn) = số vị trí × đơn giá × giờ thực tế ÷ giờ phải cung cấp cả tháng. */
export function lineAmountByHours(
  quantity: number,
  unitPrice: number,
  h: Pick<LineHours, 'requiredFullMonth' | 'actual'>,
): number {
  if (h.requiredFullMonth <= 0) return 0;
  return Math.round((quantity * unitPrice * h.actual) / h.requiredFullMonth);
}

export type AcceptanceStatusCode = 'draft' | 'approved' | 'confirmed' | 'sent';
export const ACCEPTANCE_STATUS_LABEL: Record<AcceptanceStatusCode, string> = {
  draft: 'Nháp',
  approved: 'Đã duyệt',
  confirmed: 'Đã xác nhận',
  sent: 'Đã chuyển kế toán',
};
