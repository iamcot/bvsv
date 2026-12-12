/**
 * Luật hợp đồng (ADR 0002). Hàm thuần: không đụng DB; ngày là chuỗi `YYYY-MM-DD` (ngày VN) nên so sánh bằng chuỗi.
 * Giá trị hợp đồng tính theo tháng, chưa VAT; phụ lục tạo dòng mới có hiệu lực từ ngày, không ghi đè dòng gốc.
 */

export interface ContractLineLite {
  id: string;
  quantity: number;
  /** VND một vị trí một tháng, chưa VAT (số nguyên). */
  unitPrice: number;
  fromDate: string;
  /** null = đến hết hạn hợp đồng hiện hành. */
  toDate: string | null;
  /** Ngày đầu tiên dòng không còn hiệu lực (phụ lục thay/bớt dòng). */
  closedFrom?: string | null;
}

/** Dòng có hiệu lực vào ngày `day` không. `contractEnd` là ngày hết hạn hiện hành của hợp đồng. */
export function lineActiveOn(line: ContractLineLite, contractEnd: string, day: string): boolean {
  if (day < line.fromDate) return false;
  if (day > (line.toDate ?? contractEnd)) return false;
  if (line.closedFrom && day >= line.closedFrom) return false;
  return true;
}

export interface ContractValue {
  /** Số dòng đang hiệu lực. */
  lineCount: number;
  /** Tổng số vị trí đang hiệu lực. */
  quantity: number;
  /** Giá trị một tháng chưa VAT. */
  monthlyExVat: number;
  monthlyVat: number;
  monthlyTotal: number;
}

/** Giá trị hợp đồng một tháng tại ngày `day` = tổng (số vị trí × đơn giá) của các dòng hiệu lực ngày đó. */
export function contractValueOn(
  lines: readonly ContractLineLite[],
  contractEnd: string,
  day: string,
  vatPercent: number,
): ContractValue {
  const active = lines.filter((l) => lineActiveOn(l, contractEnd, day));
  const monthlyExVat = active.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
  const monthlyVat = Math.round((monthlyExVat * vatPercent) / 100);
  return {
    lineCount: active.length,
    quantity: active.reduce((sum, l) => sum + l.quantity, 0),
    monthlyExVat,
    monthlyVat,
    monthlyTotal: monthlyExVat + monthlyVat,
  };
}

/** Thành tiền một dòng = số vị trí × đơn giá tháng × số tháng. */
export const lineAmount = (quantity: number, unitPrice: number, months: number): number =>
  Math.round(quantity * unitPrice * months);

const DAY_MS = 86_400_000;
const utcDay = (ymd: string): number => Date.parse(`${ymd}T00:00:00.000Z`);

/** Số ngày từ `from` đến `to` (to − from), âm khi `to` đã qua. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((utcDay(to) - utcDay(from)) / DAY_MS);

export type ContractStatusCode = 'draft' | 'active' | 'expired' | 'terminated' | 'cancelled';
/** Trạng thái hiển thị: `active` suy ra thành `expiring` (còn ≤ 90 ngày) hoặc `expired` (quá hạn). */
export type ContractDisplayStatus = ContractStatusCode | 'expiring';

export const EXPIRY_MILESTONES = [90, 60, 30] as const;

export function displayStatus(
  status: ContractStatusCode,
  endDate: string,
  today: string,
): ContractDisplayStatus {
  if (status !== 'active') return status;
  const left = daysBetween(today, endDate);
  if (left < 0) return 'expired';
  return left <= EXPIRY_MILESTONES[0] ? 'expiring' : 'active';
}

/**
 * Mốc cảnh báo hết hạn cần gửi hôm nay: mốc nhỏ nhất (gần hạn nhất) đã tới mà chưa gửi, vì sau thời gian
 * ngừng chạy chỉ cần báo mốc hiện tại, không dồn 90/60/30 cùng lúc. null nếu chưa tới mốc nào, đã gửi hết
 * hoặc đã quá hạn.
 */
export function dueExpiryMilestone(endDate: string, today: string, sent: readonly number[]): number | null {
  const left = daysBetween(today, endDate);
  if (left < 0) return null;
  const reached = EXPIRY_MILESTONES.filter((m) => left <= m);
  if (!reached.length) return null;
  const current = Math.min(...reached);
  return sent.includes(current) ? null : current;
}

export type AmendmentKindCode = 'extend' | 'change_quantity' | 'change_price' | 'add_site' | 'remove_site';

export const AMENDMENT_KIND_LABEL: Record<AmendmentKindCode, string> = {
  extend: 'Gia hạn',
  change_quantity: 'Đổi số vị trí',
  change_price: 'Đổi giá',
  add_site: 'Thêm mục tiêu',
  remove_site: 'Bớt mục tiêu',
};

export const CONTRACT_STATUS_LABEL: Record<ContractDisplayStatus, string> = {
  draft: 'Nháp',
  active: 'Hiệu lực',
  expiring: 'Sắp hết hạn',
  expired: 'Hết hạn',
  terminated: 'Thanh lý',
  cancelled: 'Hủy',
};

/** Lý do phụ lục không hợp lệ (null = hợp lệ). Kiểm ở API trước khi ghi. */
export function amendmentProblem(input: {
  kind: AmendmentKindCode;
  effectiveFrom: string;
  newEndDate?: string | null;
  contractStart: string;
  contractEnd: string;
  newLines: number;
  closeLines: number;
}): string | null {
  if (input.effectiveFrom < input.contractStart) return 'Ngày hiệu lực phụ lục trước ngày bắt đầu hợp đồng';
  if (input.kind === 'extend') {
    if (!input.newEndDate) return 'Phụ lục gia hạn cần ngày hết hạn mới';
    if (input.newEndDate <= input.contractEnd) return 'Ngày hết hạn mới phải sau ngày hết hạn hiện tại';
    return null;
  }
  if (input.effectiveFrom > input.contractEnd) return 'Ngày hiệu lực phụ lục sau ngày hết hạn hợp đồng';
  if (input.kind === 'remove_site') return input.closeLines ? null : 'Chọn dòng cần bớt';
  if (input.kind === 'add_site') return input.newLines ? null : 'Thêm ít nhất một dòng cho mục tiêu mới';
  if (!input.newLines) return 'Nhập dòng mới thay cho dòng cũ';
  return input.closeLines ? null : 'Chọn dòng cũ bị thay thế';
}

// ---- C2: dòng hợp đồng → định biên ------------------------------------------------

const addDayStr = (ymd: string, n: number): string =>
  new Date(utcDay(ymd) + n * DAY_MS).toISOString().slice(0, 10);

/** Thứ trong tuần theo định biên: 1 = Thứ Hai … 7 = Chủ nhật. */
export const SCHEDULE_WEEKDAYS: Record<'all_days' | 'workdays', number[]> = {
  all_days: [1, 2, 3, 4, 5, 6, 7],
  workdays: [1, 2, 3, 4, 5],
};

/**
 * Khoảng ngày định biên của một dòng: từ `fromDate` đến ngày sớm nhất trong (toDate, ngày trước closedFrom, hết hạn hợp đồng).
 * null = dòng không còn ngày nào hiệu lực (không sinh định biên).
 */
export function requirementSpan(
  line: Pick<ContractLineLite, 'fromDate' | 'toDate' | 'closedFrom'>,
  contractEnd: string,
): { from: string; to: string } | null {
  const ends = [line.toDate ?? contractEnd, contractEnd];
  if (line.closedFrom) ends.push(addDayStr(line.closedFrom, -1));
  const to = ends.reduce((m, d) => (d < m ? d : m));
  return to < line.fromDate ? null : { from: line.fromDate, to };
}

export const REQUIREMENT_SKIP_REASON = {
  no_post: 'Dòng chưa chọn vị trí gác',
  no_shift: 'Dòng chưa chọn mẫu ca',
  conflict: 'Trùng định biên đã có ở vị trí và ca này (thứ, khoảng ngày)',
} as const;
