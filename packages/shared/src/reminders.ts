import { z } from 'zod';
import { workDateOf } from './time.js';

/**
 * Nhắc việc chung (hồ sơ khách hàng: sinh nhật, sau này hợp đồng, kỷ niệm...). Một việc có ngày xảy ra (+ giờ),
 * lặp hằng năm hoặc một lần, và nhắc trước X ngày + Y giờ. Thuần, có test; worker dùng `reminderDue` để biết đến giờ gửi chưa.
 */
export const REMINDER_CONFIG_KEY = 'reminder_config';

export const REMINDER_REPEATS = ['none', 'yearly'] as const;
export type ReminderRepeat = (typeof REMINDER_REPEATS)[number];

export const REMINDER_KIND_LABEL: Record<string, string> = {
  birthday: 'Sinh nhật',
  custom: 'Nhắc việc',
};

export const REMINDER_SUBJECT_LABEL: Record<string, string> = {
  customer: 'Khách hàng',
};

/** Cấu hình chung (settings.reminder_config): người nhận mặc định của mọi việc nhắc. */
export const reminderConfigSchema = z.object({
  /** Luôn gửi cho mọi tài khoản admin đang hoạt động. */
  includeAdmins: z.boolean().default(true),
  /** Người nhận thêm (id tài khoản). */
  userIds: z.array(z.string().length(36)).max(100).default([]),
});
export type ReminderConfig = z.infer<typeof reminderConfigSchema>;
export const DEFAULT_REMINDER_CONFIG: ReminderConfig = { includeAdmins: true, userIds: [] };

const ymdRe = /^\d{4}-\d{2}-\d{2}$/;

export const reminderInputSchema = z
  .object({
    subjectType: z.enum(['customer']).nullable().optional(),
    subjectId: z.string().length(36).nullable().optional(),
    title: z.string().trim().min(1).max(191),
    note: z.string().trim().max(500).nullable().optional(),
    eventDate: z.string().regex(ymdRe).refine(isValidYmd, 'Ngày không hợp lệ'),
    eventTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .default('08:00'),
    repeat: z.enum(REMINDER_REPEATS).default('none'),
    leadDays: z.number().int().min(0).max(365).default(0),
    leadHours: z.number().int().min(0).max(23).default(0),
    notifyDefaults: z.boolean().default(true),
    recipientIds: z.array(z.string().length(36)).max(50).default([]),
    isActive: z.boolean().default(true),
  })
  .refine((v) => !v.subjectType === !v.subjectId, {
    message: 'Chọn đủ loại và đối tượng, hoặc để trống cả hai',
    path: ['subjectId'],
  });
export type ReminderInput = z.infer<typeof reminderInputSchema>;

function isValidYmd(s: string): boolean {
  if (!ymdRe.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const pad = (n: number) => String(n).padStart(2, '0');
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Ngày xảy ra trong năm `year` của một việc lặp hằng năm (29/2 → 28/2 năm không nhuận). */
export function yearlyOccurrence(eventYmd: string, year: number): string {
  const month = Number(eventYmd.slice(5, 7));
  let day = Number(eventYmd.slice(8, 10));
  if (month === 2 && day === 29 && !isLeap(year)) day = 28;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Lần xảy ra kế tiếp (YYYY-MM-DD) từ hôm nay (kể cả hôm nay). Một lần mà đã qua → null. */
export function nextOccurrence(eventYmd: string, repeat: ReminderRepeat, today: string): string | null {
  if (repeat === 'none') return eventYmd >= today ? eventYmd : null;
  const y = Number(today.slice(0, 4));
  const thisYear = yearlyOccurrence(eventYmd, y);
  return thisYear >= today ? thisYear : yearlyOccurrence(eventYmd, y + 1);
}

/** Thời điểm gửi nhắc: ngày xảy ra + giờ (giờ Việt Nam, UTC+7) trừ đi số ngày và số giờ nhắc trước. */
export function reminderFireAt(
  occurrenceYmd: string,
  eventTime: string,
  leadDays: number,
  leadHours: number,
): Date {
  const [y, m, d] = occurrenceYmd.split('-').map(Number) as [number, number, number];
  const [hh, mm] = eventTime.split(':').map(Number) as [number, number];
  const at = Date.UTC(y, m - 1, d, hh - 7, mm);
  return new Date(at - (leadDays * 24 + leadHours) * 3_600_000);
}

export interface ReminderSchedule {
  eventDate: string;
  eventTime: string;
  repeat: ReminderRepeat;
  leadDays: number;
  leadHours: number;
}

/**
 * Lần xảy ra cần nhắc ngay lúc `now`: đã đến giờ nhắc và sự việc chưa qua. Chưa đến giờ, hoặc việc một lần đã qua → null.
 * Việc tạo muộn (đã quá giờ nhắc nhưng chưa tới ngày) vẫn nhắc ngay ở lần quét kế tiếp.
 */
export function reminderDue(r: ReminderSchedule, now: Date): string | null {
  const today = workDateOf(now);
  const occ = nextOccurrence(r.eventDate, r.repeat, today);
  if (!occ) return null;
  return now.getTime() >= reminderFireAt(occ, r.eventTime, r.leadDays, r.leadHours).getTime() ? occ : null;
}

/** Số ngày từ hôm nay đến ngày xảy ra (0 = hôm nay). */
export function daysUntil(occurrenceYmd: string, today: string): number {
  return Math.round(
    (Date.parse(`${occurrenceYmd}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
}

/** "trước 1 ngày", "trước 2 ngày 3 giờ", "trước 6 giờ", "đúng giờ". */
export function leadLabel(leadDays: number, leadHours: number): string {
  const parts = [leadDays ? `${leadDays} ngày` : '', leadHours ? `${leadHours} giờ` : ''].filter(Boolean);
  return parts.length ? `trước ${parts.join(' ')}` : 'đúng ngày';
}

/** Tuổi sắp tròn (nếu biết năm sinh) vào lần sinh nhật `occurrenceYmd`. */
export function ageAt(birthYear: number | null | undefined, occurrenceYmd: string): number | null {
  if (!birthYear) return null;
  const age = Number(occurrenceYmd.slice(0, 4)) - birthYear;
  return age > 0 && age < 130 ? age : null;
}

/** Ngày sinh từ các cột hồ sơ → YYYY-MM-DD dùng làm `eventDate` (năm trống thì dùng năm nhuận 2000 để 29/2 hợp lệ). */
export function birthdayEventDate(day: number, month: number, year?: number | null): string {
  return `${year ?? 2000}-${pad(month)}-${pad(day)}`;
}

/** Kiểm tra ngày/tháng/năm sinh; trả lỗi tiếng Việt hoặc null. */
export function birthdayProblem(
  day?: number | null,
  month?: number | null,
  year?: number | null,
): string | null {
  if (day == null && month == null && year == null) return null;
  if (day == null || month == null) return 'Nhập đủ ngày và tháng sinh';
  const ymd = birthdayEventDate(day, month, year);
  if (!isValidYmd(ymd)) return 'Ngày sinh không hợp lệ';
  if (year != null && (year < 1900 || year > new Date().getUTCFullYear())) return 'Năm sinh không hợp lệ';
  return null;
}

export const customerProfileSchema = z.object({
  birthdayOf: z.string().trim().max(191).nullable().optional(),
  birthDay: z.number().int().min(1).max(31).nullable().optional(),
  birthMonth: z.number().int().min(1).max(12).nullable().optional(),
  birthYear: z.number().int().min(1900).max(2100).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
  /** Nhắc trước (chỉ áp lên việc nhắc sinh nhật tự sinh). */
  leadDays: z.number().int().min(0).max(365).default(1),
  leadHours: z.number().int().min(0).max(23).default(0),
});
export type CustomerProfileInput = z.infer<typeof customerProfileSchema>;
