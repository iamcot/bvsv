import { workDateOf } from './time.js';

/**
 * Luật thời gian ca (thuần). Giờ trong mẫu ca là giờ Việt Nam (UTC+7, không có giờ mùa hè);
 * kết quả là thời điểm UTC. Ca qua đêm thuộc ngày bắt đầu ca (`workDate`).
 */
const VN_OFFSET_MIN = 7 * 60;
const DAY_MIN = 24 * 60;

export interface ShiftTemplateTimes {
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  checkinFrom: string;
  checkinTo: string;
  checkoutFrom: string;
  checkoutTo: string;
  lockAfterMin: number;
  paidHours: number;
  workUnits: number;
}

export interface ShiftOccurrence {
  startAt: Date;
  endAt: Date;
  checkinFrom: Date;
  checkinTo: Date;
  checkoutFrom: Date;
  checkoutTo: Date;
  /** Sau thời điểm này công của ca bị khóa (end + lockAfterMin). */
  lockAt: Date;
}

const minutesOf = (hhmm: string): number => {
  const [h, m] = hhmm.split(':');
  return Number(h) * 60 + Number(m);
};

/** Số phút kể từ 00:00 giờ VN của `workDate` → thời điểm UTC. */
export function vnInstant(workDate: string, minutesFromMidnight: number): Date {
  const [y, mo, d] = workDate.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, mo - 1, d, 0, minutesFromMidnight - VN_OFFSET_MIN));
}

export function shiftOccurrence(workDate: string, t: ShiftTemplateTimes): ShiftOccurrence {
  const start = minutesOf(t.startTime);
  let end = minutesOf(t.endTime);
  if (t.crossesMidnight || end <= start) end += DAY_MIN;

  // Khung chấm vào tính quanh giờ vào; khung chấm ra tính quanh giờ ra. Mốc nào sớm hơn giờ tham chiếu
  // một nửa ngày thì sang ngày kế (vd. ca 18:00-06:00, khung ra 05:30-07:30 nằm ở ngày hôm sau).
  const around = (hhmm: string, ref: number): number => {
    let m = minutesOf(hhmm) + Math.floor(ref / DAY_MIN) * DAY_MIN;
    while (m < ref - DAY_MIN / 2) m += DAY_MIN;
    while (m > ref + DAY_MIN / 2) m -= DAY_MIN;
    return m;
  };
  const inFrom = around(t.checkinFrom, start);
  let inTo = around(t.checkinTo, start);
  if (inTo < inFrom) inTo += DAY_MIN;
  const outFrom = around(t.checkoutFrom, end);
  let outTo = around(t.checkoutTo, end);
  if (outTo < outFrom) outTo += DAY_MIN;

  return {
    startAt: vnInstant(workDate, start),
    endAt: vnInstant(workDate, end),
    checkinFrom: vnInstant(workDate, inFrom),
    checkinTo: vnInstant(workDate, inTo),
    checkoutFrom: vnInstant(workDate, outFrom),
    checkoutTo: vnInstant(workDate, outTo),
    lockAt: vnInstant(workDate, end + t.lockAfterMin),
  };
}

export const inWindow = (at: Date, from: Date, to: Date): boolean => at >= from && at <= to;

export type DayStatusCode = 'ok' | 'late' | 'missing_in' | 'missing_out' | 'absent';

export interface DayComputation {
  inAt: Date | null;
  outAt: Date | null;
  workedMinutes: number;
  nightMinutes: number;
  lateMinutes: number;
  earlyMinutes: number;
  workUnits: number;
  status: DayStatusCode;
}

/** Dung sai đi muộn/về sớm (phút) trước khi tính là muộn/sớm: mặc định, chủ dự án đổi theo quy chế. */
export const DEFAULT_TOLERANCE_MIN = 5;

/** Số phút của đoạn [a,b) rơi vào khung đêm 22:00–06:00 giờ VN. */
export function nightMinutesBetween(a: Date, b: Date): number {
  if (b <= a) return 0;
  let total = 0;
  const day0 = workDateOf(a);
  for (let off = -1; off <= Math.ceil((b.getTime() - a.getTime()) / 86400000) + 1; off++) {
    const d = workDateOf(new Date(vnInstant(day0, 0).getTime() + off * 86400000));
    for (const [s, e] of [
      [0, 6 * 60],
      [22 * 60, DAY_MIN],
    ] as const) {
      const from = Math.max(a.getTime(), vnInstant(d, s).getTime());
      const to = Math.min(b.getTime(), vnInstant(d, e).getTime());
      if (to > from) total += (to - from) / 60000;
    }
  }
  return Math.round(total);
}

/**
 * Tính công một ca từ lượt vào/ra đã chọn. Quyết định ca đã khóa hay chưa là việc của người gọi:
 * thiếu vào/ra chỉ có nghĩa là vắng/thiếu khi ca đã quá giờ khóa.
 */
export function computeDay(
  occ: ShiftOccurrence,
  t: Pick<ShiftTemplateTimes, 'paidHours' | 'workUnits'>,
  inAt: Date | null,
  outAt: Date | null,
  opts: { toleranceMin?: number; fullShiftIfPunched?: boolean } = {},
): DayComputation {
  const tol = opts.toleranceMin ?? DEFAULT_TOLERANCE_MIN;
  const minutes = (a: Date, b: Date): number => Math.round((b.getTime() - a.getTime()) / 60000);
  const base = {
    inAt,
    outAt,
    workedMinutes: 0,
    nightMinutes: 0,
    lateMinutes: 0,
    earlyMinutes: 0,
    workUnits: 0,
  };
  if (!inAt && !outAt) return { ...base, status: 'absent' };
  if (!inAt) return { ...base, status: 'missing_in' };
  const late = Math.max(0, minutes(occ.startAt, inAt));
  if (!outAt) return { ...base, lateMinutes: late > tol ? late : 0, status: 'missing_out' };
  if (opts.fullShiftIfPunched) {
    // Công tắc dung sai: đủ vào + ra thì tính đủ công ca, không muộn/sớm.
    return {
      inAt,
      outAt,
      workedMinutes: Math.max(0, minutes(inAt, outAt)),
      nightMinutes: nightMinutesBetween(inAt, outAt),
      lateMinutes: 0,
      earlyMinutes: 0,
      workUnits: t.workUnits,
      status: 'ok',
    };
  }
  const early = Math.max(0, minutes(outAt, occ.endAt));
  const worked = Math.max(0, minutes(inAt, outAt));
  const paid = t.paidHours * 60;
  const ratio = paid > 0 ? Math.min(1, worked / paid) : 0;
  return {
    inAt,
    outAt,
    workedMinutes: worked,
    nightMinutes: nightMinutesBetween(inAt, outAt),
    lateMinutes: late > tol ? late : 0,
    earlyMinutes: early > tol ? early : 0,
    workUnits: Math.round(t.workUnits * ratio * 100) / 100,
    status: late > tol ? 'late' : 'ok',
  };
}

/** Nguồn lịch ca của người đến bổ sung (điều động, trực thay): không áp khung chấm vào của người phân ca. */
export const isArrivalSource = (source: string | null | undefined): boolean =>
  source === 'dispatch' || source === 'swap';

/**
 * Khung chấm vào thực tế của một lượt xếp ca. Người phân ca: [checkinFrom, checkinTo]. Người đến do điều động/trực
 * thay: được chấm vào lúc tới, từ `checkinFrom` tới hết ca (`endAt`), và không tính đi muộn.
 */
export function checkinWindow(occ: ShiftOccurrence, source?: string | null): { from: Date; to: Date } {
  return isArrivalSource(source)
    ? { from: occ.checkinFrom, to: occ.endAt }
    : { from: occ.checkinFrom, to: occ.checkinTo };
}
