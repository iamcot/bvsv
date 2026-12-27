import { z } from 'zod';
import { BUSINESS_TIMEZONE } from './time.js';

/**
 * Chấm công cán bộ, nhân viên (tự chấm trên điện thoại), tách khỏi chấm công bảo vệ theo lịch ca.
 * Đi trễ, về sớm hay ở ngoài vị trí vẫn chấm được và tính đủ công; chỉ ghi cờ để quản lý biết.
 */
export const STAFF_ATTENDANCE_KEY = 'staff_attendance';
export const DEFAULT_STAFF_RADIUS_M = 30_000;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ dạng HH:mm');
const radius = z.number().int().min(10).max(1_000_000);

export const staffConfigSchema = z
  .object({
    method: z.enum(['face', 'button']),
    startTime: time,
    endTime: time,
    lateAfterMin: z.number().int().min(0).max(240),
    /** 1 = Thứ Hai ... 7 = Chủ nhật. */
    workdays: z.array(z.number().int().min(1).max(7)).min(1),
    radiusM: radius,
    /** Người nhận thông báo khi có lượt chấm ngoài vị trí hoặc khuôn mặt không khớp. */
    notifyUserIds: z.array(z.string().length(36)).max(50).default([]),
  })
  .refine((c) => c.startTime < c.endTime, { message: 'Giờ ra phải sau giờ vào', path: ['endTime'] });
export type StaffConfig = z.infer<typeof staffConfigSchema>;

export const DEFAULT_STAFF_CONFIG: StaffConfig = {
  method: 'face',
  startTime: '08:00',
  endTime: '17:00',
  lateAfterMin: 10,
  workdays: [1, 2, 3, 4, 5, 6],
  radiusM: DEFAULT_STAFF_RADIUS_M,
  notifyUserIds: [],
};

/** Nơi làm việc của một đơn vị; giờ và cự ly để trống thì theo cấu hình chung. */
export const staffWorkplaceSchema = z
  .object({
    address: z.string().trim().max(255).default(''),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    startTime: time.nullable().default(null),
    endTime: time.nullable().default(null),
    radiusM: radius.nullable().default(null),
    allowOutside: z.boolean().default(true),
  })
  .refine((w) => (w.startTime === null) === (w.endTime === null), {
    message: 'Nhập cả giờ vào và giờ ra, hoặc để trống cả hai',
    path: ['endTime'],
  })
  .refine((w) => w.startTime === null || w.endTime === null || w.startTime < w.endTime, {
    message: 'Giờ ra phải sau giờ vào',
    path: ['endTime'],
  });

/** Cờ của lượt chấm làm gửi thông báo cho danh sách người nhận. */
export const STAFF_NOTIFY_FLAGS = ['out_of_range', 'face_mismatch', 'face_gray'];

export const STAFF_FLAG_LABEL: Record<string, string> = {
  late: 'Đi trễ',
  early_leave: 'Về sớm',
  out_of_range: 'Ngoài vị trí',
  no_gps: 'Không có GPS',
  missing_in: 'Thiếu giờ vào',
  missing_out: 'Thiếu giờ ra',
  off_day: 'Ngày nghỉ',
  face_mismatch: 'Mặt không khớp',
  face_gray: 'Mặt chưa chắc khớp',
  face_unverified: 'Chưa đối chiếu mặt',
};

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: BUSINESS_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
/** Số phút từ 00:00 giờ Việt Nam. */
export function vnMinutes(at: Date): number {
  const [h = 0, m = 0] = clock.format(at).split(':').map(Number);
  return h * 60 + m;
}
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** 1 = Thứ Hai ... 7 = Chủ nhật, của ngày YYYY-MM-DD. */
export const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

/** Cờ theo giờ của một lượt chấm. Ngày không làm việc không tính trễ / sớm. */
export function staffTimeFlags(
  kind: 'in' | 'out',
  at: Date,
  workDate: string,
  hours: { startTime: string; endTime: string; lateAfterMin: number; workdays: readonly number[] },
): string[] {
  if (!hours.workdays.includes(weekdayOf(workDate))) return ['off_day'];
  const m = vnMinutes(at);
  if (kind === 'in') return m > minutesOf(hours.startTime) + hours.lateAfterMin ? ['late'] : [];
  return m < minutesOf(hours.endTime) ? ['early_leave'] : [];
}

export interface StaffPunchLike {
  kind: 'in' | 'out';
  at: Date;
  flags: readonly string[];
}

/**
 * Công một ngày: lượt vào đầu tiên, lượt ra cuối cùng. Có bất kỳ lượt chấm nào là đủ 1 công.
 * `past` = ngày đã qua (thiếu giờ ra mới tính là thiếu).
 */
export function summarizeStaffDay<T extends StaffPunchLike>(punches: readonly T[], past: boolean) {
  const sorted = [...punches].sort((a, b) => a.at.getTime() - b.at.getTime());
  const first = sorted.find((p) => p.kind === 'in') ?? null;
  const last = sorted.filter((p) => p.kind === 'out').at(-1) ?? null;
  const flags = new Set([...(first?.flags ?? []), ...(last?.flags ?? [])]);
  if (!first && last) flags.add('missing_in');
  if (first && !last && past) flags.add('missing_out');
  return { in: first, out: last, flags: [...flags], workUnits: sorted.length ? 1 : 0 };
}
