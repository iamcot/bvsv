import { z } from 'zod';

/** Quy tắc toàn hệ thống do quản trị/Trưởng phòng HC chỉnh (lưu ở bảng `settings`, khóa `rules`). */
export const RULES_KEY = 'rules';

export const RULE_LIMITS = {
  toleranceMin: { min: 0, max: 60 },
  requestMaxAgeDays: { min: 1, max: 60 },
  manualPunchMonthlyCap: { min: 0, max: 200 },
  dispatchRadiusKm: { min: 1, max: 300 },
} as const;

const int = (k: keyof typeof RULE_LIMITS) => z.number().int().min(RULE_LIMITS[k].min).max(RULE_LIMITS[k].max);

export const rulesSchema = z.object({
  /** Dung sai đi muộn/về sớm (phút) trước khi tính là muộn/sớm. */
  toleranceMin: int('toleranceMin'),
  /** Chỉ lập đơn giải trình trong số ngày này sau ngày công. */
  requestMaxAgeDays: int('requestMaxAgeDays'),
  /** Số lượt chấm chọn tay tối đa mỗi người chấm mỗi tháng. */
  manualPunchMonthlyCap: int('manualPunchMonthlyCap'),
  /** Điều động: ưu tiên người đang làm ở mục tiêu cách mục tiêu cần người trong bán kính này (km). */
  dispatchRadiusKm: int('dispatchRadiusKm'),
  /**
   * Công tắc tạm: bật thì chỉ cần đủ 2 lượt chấm vào và ra là tính đủ công ca (bỏ qua đi muộn/về sớm, thiếu giờ).
   * Mặc định tắt.
   */
  fullShiftIfPunched: z.boolean().default(false),
});
export type Rules = z.infer<typeof rulesSchema>;

const envInt = (v: string | undefined, d: number): number =>
  v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d;

/** Giá trị mặc định khi chưa cấu hình: lấy từ biến môi trường cũ nếu có, để không đổi hành vi đang chạy. */
export function defaultRules(env: Record<string, string | undefined> = {}): Rules {
  return {
    toleranceMin: 5,
    requestMaxAgeDays: envInt(env.REQUEST_MAX_AGE_DAYS, 3),
    manualPunchMonthlyCap: envInt(env.MANUAL_PUNCH_MONTHLY_CAP, 20),
    dispatchRadiusKm: 30,
    fullShiftIfPunched: false,
  };
}

/** Trộn giá trị đã lưu lên mặc định; trường hỏng/thiếu rơi về mặc định (không làm hỏng chấm công). */
export function mergeRules(stored: unknown, defaults: Rules): Rules {
  const out: Rules = { ...defaults };
  if (stored && typeof stored === 'object') {
    const src = stored as Record<string, unknown>;
    for (const k of Object.keys(RULE_LIMITS) as (keyof typeof RULE_LIMITS)[]) {
      const parsed = rulesSchema.shape[k].safeParse(src[k]);
      if (parsed.success) out[k] = parsed.data;
    }
    if (typeof src.fullShiftIfPunched === 'boolean') out.fullShiftIfPunched = src.fullShiftIfPunched;
  }
  return out;
}
