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
  field: 'Từ hồ sơ khách',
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

export const FIELD_DATA_TYPES = ['text', 'longtext', 'date', 'number', 'phone', 'email', 'url'] as const;
export type FieldDataType = (typeof FIELD_DATA_TYPES)[number];
export const FIELD_DATA_TYPE_LABEL: Record<FieldDataType, string> = {
  text: 'Chữ ngắn',
  longtext: 'Chữ dài',
  date: 'Ngày (có thể nhắc lịch)',
  number: 'Số',
  phone: 'Số điện thoại',
  email: 'Email',
  url: 'Đường dẫn web',
};

/** Năm giả khi chưa biết năm (nhuận, để 29/2 hợp lệ). */
const NO_YEAR = 2000;

/** Ngày hồ sơ: "YYYY-MM-DD" hoặc "MM-DD" (chưa biết năm). Trả ngày đầy đủ dùng làm `eventDate`, hoặc null nếu sai. */
export function parseFieldDate(value: string): { ymd: string; year: number | null } | null {
  const full = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (full) return isValidYmd(value) ? { ymd: value, year: Number(full[1]) } : null;
  const md = /^(\d{2})-(\d{2})$/.exec(value);
  if (md) {
    const ymd = `${NO_YEAR}-${value}`;
    return isValidYmd(ymd) ? { ymd, year: null } : null;
  }
  return null;
}

/** Kiểm tra giá trị theo kiểu dữ liệu; trả lỗi tiếng Việt hoặc null. */
export function fieldValueProblem(dataType: string, value: string): string | null {
  const v = value.trim();
  if (!v) return 'Chưa nhập giá trị';
  switch (dataType) {
    case 'date': {
      const d = parseFieldDate(v);
      if (!d) return 'Ngày không hợp lệ';
      if (d.year != null && (d.year < 1900 || d.year > new Date().getUTCFullYear() + 50))
        return 'Năm không hợp lệ';
      return null;
    }
    case 'number':
      return Number.isFinite(Number(v)) ? null : 'Phải là số';
    case 'phone':
      return /^\+?[\d .()-]{8,20}$/.test(v) ? null : 'Số điện thoại không hợp lệ';
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : 'Email không hợp lệ';
    case 'url':
      return /^https?:\/\/\S+$/i.test(v) ? null : 'Đường dẫn phải bắt đầu bằng http:// hoặc https://';
    default:
      return v.length > 1000 ? 'Tối đa 1000 ký tự' : null;
  }
}

export const customerFieldTypeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{1,31}$/, 'Mã gồm chữ thường, số, gạch dưới, bắt đầu bằng chữ'),
  label: z.string().trim().min(1).max(100),
  dataType: z.enum(FIELD_DATA_TYPES),
  remindable: z.boolean().default(false),
  defaultRepeat: z.enum(REMINDER_REPEATS).default('none'),
  defaultLeadDays: z.number().int().min(0).max(365).default(0),
  defaultLeadHours: z.number().int().min(0).max(23).default(0),
  showAge: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(10000).default(0),
  isActive: z.boolean().default(true),
});
export type CustomerFieldTypeInput = z.infer<typeof customerFieldTypeSchema>;

export const customerProfileSchema = z.object({
  fields: z
    .array(
      z.object({
        id: z.string().length(36).optional(),
        typeId: z.string().length(36),
        label: z.string().trim().max(191).nullable().optional(),
        value: z.string().trim().max(1000),
        remind: z.boolean().default(false),
        remindRepeat: z.enum(REMINDER_REPEATS).default('none'),
        remindLeadDays: z.number().int().min(0).max(365).default(0),
        remindLeadHours: z.number().int().min(0).max(23).default(0),
      }),
    )
    .max(200),
});
export type CustomerProfileInput = z.infer<typeof customerProfileSchema>;
