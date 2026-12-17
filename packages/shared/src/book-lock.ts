import { z } from 'zod';
import { workDateOf } from './time.js';

/**
 * Khóa sổ dữ liệu: admin chọn một ngày, mọi dữ liệu có ngày <= mốc đó coi là đã chuẩn và bị khóa.
 * Sửa dữ liệu kỳ đã khóa phải xin mở khóa (admin duyệt, có lý do, có thời hạn).
 */
export const BOOK_LOCK_KEY = 'book_lock';

/** Nhóm nghiệp vụ bị khóa. Một yêu cầu mở khóa chọn một hay nhiều nhóm. */
export const BOOK_DOMAINS = ['attendance', 'contracts', 'payroll'] as const;
export type BookDomain = (typeof BOOK_DOMAINS)[number];
export const BOOK_DOMAIN_LABEL: Record<BookDomain, string> = {
  attendance: 'Chấm công, phân ca, đơn từ, điều động',
  contracts: 'Hợp đồng: phụ lục, nghiệm thu, công nợ, phiếu thu',
  payroll: 'Lương và chi phí: bảng lương, khấu trừ, chi phí mục tiêu/văn phòng',
};

const ymd = /^\d{4}-\d{2}-\d{2}$/;
const ym = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isYmd(s: string): boolean {
  if (!ymd.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** YYYY-MM-DD của một Date lưu kiểu DATE (UTC nửa đêm) hoặc chuỗi ngày. */
export function dateKey(d: Date | string): string {
  return typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10);
}

/** Ngày đầu tháng "YYYY-MM" -> "YYYY-MM-01". */
export function monthStart(month: string): string {
  if (!ym.test(month)) throw new Error(`Tháng không hợp lệ: ${month}`);
  return `${month}-01`;
}

/** Ngày bị khóa khi nằm trong khoảng đến hết mốc khóa. Chưa có mốc = không khóa gì. */
export function isDateLocked(date: Date | string, lockDate: string | null): boolean {
  return lockDate !== null && dateKey(date) <= lockDate;
}

/**
 * Mốc khóa mới phải là một ngày đã qua (đến hôm qua) để không chặn công việc đang diễn ra hôm nay.
 * Trả về lý do không hợp lệ, hoặc null nếu ổn.
 */
export function lockDateProblem(date: string, now: Date): string | null {
  if (!isYmd(date)) return 'Ngày khóa không hợp lệ';
  const today = workDateOf(now);
  if (date >= today) return 'Chỉ khóa được đến hết ngày hôm qua';
  return null;
}

/** Quyền mở khóa đã được duyệt cho một người. */
export interface UnlockGrant {
  requesterId: string;
  domains: readonly BookDomain[];
  fromDate: string;
  toDate: string;
  /** Hết hạn (ISO) */
  expiresAt: string;
}

/** Phần của khoảng [from, to] nằm trong vùng đã khóa (<= mốc); null nếu không đụng vùng khóa. */
export function lockedPortion(
  from: string,
  to: string,
  lockDate: string | null,
): { from: string; to: string } | null {
  if (lockDate === null || from > lockDate) return null;
  return { from, to: to < lockDate ? to : lockDate };
}

/** Một quyền mở khóa còn hiệu lực phủ hết phần bị khóa [from, to] của (người, nhóm) tại thời điểm `now`. */
export function grantCovers(
  grants: readonly UnlockGrant[],
  userIds: readonly string[],
  domain: BookDomain,
  from: string,
  to: string,
  now: Date,
): boolean {
  const t = now.toISOString();
  return grants.some(
    (g) =>
      userIds.includes(g.requesterId) &&
      g.domains.includes(domain) &&
      g.fromDate <= from &&
      to <= g.toDate &&
      g.expiresAt > t,
  );
}

/** Thời hạn mở khóa tối đa (giờ) và mặc định. */
export const UNLOCK_MAX_HOURS = 168;
export const UNLOCK_DEFAULT_HOURS = 24;

export const lockInputSchema = z.object({
  lockDate: z.string().refine(isYmd, 'Ngày khóa không hợp lệ'),
  note: z.string().trim().max(500).optional(),
});

const domainsSchema = z
  .array(z.enum(BOOK_DOMAINS))
  .min(1, 'Chọn ít nhất một nhóm dữ liệu')
  .max(BOOK_DOMAINS.length);

export const unlockRequestSchema = z
  .object({
    domains: domainsSchema,
    fromDate: z.string().refine(isYmd, 'Từ ngày không hợp lệ'),
    toDate: z.string().refine(isYmd, 'Đến ngày không hợp lệ'),
    reason: z.string().trim().min(10, 'Nêu rõ lý do (ít nhất 10 ký tự)').max(1000),
    /** Số giờ xin mở (người xin đề xuất, admin có thể đổi khi duyệt). */
    hours: z.number().int().min(1).max(UNLOCK_MAX_HOURS).default(UNLOCK_DEFAULT_HOURS),
  })
  .refine((v) => v.fromDate <= v.toDate, {
    message: 'Từ ngày phải trước hoặc bằng đến ngày',
    path: ['toDate'],
  });
export type UnlockRequestInput = z.infer<typeof unlockRequestSchema>;

export const unlockDecisionSchema = z.object({
  approve: z.boolean(),
  note: z.string().trim().max(500).optional(),
  /** Chỉ khi duyệt: số giờ cho phép sửa (mặc định theo đề xuất). */
  hours: z.number().int().min(1).max(UNLOCK_MAX_HOURS).optional(),
});
export type UnlockDecisionInput = z.infer<typeof unlockDecisionSchema>;

/** Khoảng ngày của một tháng "YYYY-MM": ngày đầu và ngày cuối. */
export function monthRange(month: string): { from: string; to: string } {
  const from = monthStart(month);
  const [y, m] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from, to: `${month}-${String(last).padStart(2, '0')}` };
}
