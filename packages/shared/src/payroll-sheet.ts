/**
 * Bảng lương theo mẫu kế toán (C7): khoản trừ chi tiết, làm tròn tiền chi, kênh chi và kế hoạch chi theo đơn vị chi.
 * Thuần, không đọc DB. Hệ thống chỉ ghi nhận đơn vị chi và kênh chi để kế toán chia tiền; không suy luận lý do.
 */

/** Các khoản trừ kế toán nhập tay, đúng cột của mẫu bảng lương. Bảo hiểm người lao động do hệ thống tính riêng. */
export const DEDUCTION_ITEMS = [
  { key: 'advance', label: 'Tạm ứng' },
  { key: 'penalty', label: 'Phạt vi phạm' },
  { key: 'other', label: 'Giảm trừ khác' },
  { key: 'certFire', label: 'Chứng chỉ PCCC' },
  { key: 'certGuard', label: 'Chứng chỉ bảo vệ' },
  { key: 'certCcht', label: 'Chứng chỉ CCHT' },
  { key: 'uniformDeposit', label: 'Đặt cọc đồng phục' },
  { key: 'probationFee', label: 'Tiền thử việc' },
  { key: 'unionFee', label: 'KPCĐ' },
  { key: 'fundTttt', label: 'Quỹ TTTT' },
] as const;
export type DeductionKey = (typeof DEDUCTION_ITEMS)[number]['key'];
export type DeductionItems = Partial<Record<DeductionKey, number>>;
const KEYS = new Set<string>(DEDUCTION_ITEMS.map((d) => d.key));

/** Giữ lại khoản trừ hợp lệ (khóa có trong danh mục, số nguyên dương). */
export function cleanDeductionItems(raw: unknown): DeductionItems {
  const out: DeductionItems = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = typeof v === 'number' ? Math.round(v) : Number.NaN;
    if (KEYS.has(k) && Number.isFinite(n) && n > 0) out[k as DeductionKey] = n;
  }
  return out;
}
export const sumDeductionItems = (items: DeductionItems): number =>
  Object.values(items).reduce<number>((n, v) => n + (v ?? 0), 0);

/** Tiền chuyển khoản = thực nhận làm tròn đến nghìn đồng (như `ROUND(.., -3)` của mẫu), không âm. */
export function payoutAmount(net: number): number {
  if (net <= 0) return 0;
  return Math.round(net / 1000) * 1000;
}

export interface PayoutLine {
  payUnitId: string | null;
  payChannelId: string | null;
  amount: number;
}
export interface PayoutGroup {
  payUnitId: string | null;
  payChannelId: string | null;
  transfers: number;
  amount: number;
  fee: number;
}
/**
 * Kế hoạch chi: gộp theo (đơn vị chi, kênh chi). Phí chuyển = số lượt chuyển × phí của kênh.
 * Dòng chưa gán đơn vị hoặc kênh nằm ở nhóm có `null` để kế toán thấy và gán.
 * Dòng có tiền chi 0 không tính lượt chuyển.
 */
export function payoutPlan(
  lines: PayoutLine[],
  feeOfChannel: (channelId: string | null) => number,
): PayoutGroup[] {
  const map = new Map<string, PayoutGroup>();
  for (const l of lines) {
    if (l.amount <= 0) continue;
    const k = `${l.payUnitId ?? ''}|${l.payChannelId ?? ''}`;
    const g = map.get(k) ?? {
      payUnitId: l.payUnitId,
      payChannelId: l.payChannelId,
      transfers: 0,
      amount: 0,
      fee: 0,
    };
    g.transfers += 1;
    g.amount += l.amount;
    g.fee += feeOfChannel(l.payChannelId);
    map.set(k, g);
  }
  return [...map.values()];
}
