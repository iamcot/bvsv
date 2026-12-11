export type Rules = { toleranceMin: number; requestMaxAgeDays: number; manualPunchMonthlyCap: number };

/** Nhãn và giới hạn khớp `RULE_LIMITS` ở packages/shared (máy chủ vẫn kiểm lại). */
export const RULE_FIELDS: {
  key: keyof Rules;
  label: string;
  hint: string;
  unit: string;
  min: number;
  max: number;
}[] = [
  {
    key: 'toleranceMin',
    label: 'Dung sai đi muộn / về sớm',
    hint: 'Muộn hoặc sớm không quá số phút này thì không bị tính',
    unit: 'phút',
    min: 0,
    max: 60,
  },
  {
    key: 'requestMaxAgeDays',
    label: 'Hạn lập đơn giải trình',
    hint: 'Chỉ lập đơn cho ngày công trong khoảng này',
    unit: 'ngày',
    min: 1,
    max: 60,
  },
  {
    key: 'manualPunchMonthlyCap',
    label: 'Hạn mức chấm chọn tay',
    hint: 'Số lượt chọn tay tối đa mỗi cán bộ mỗi tháng (0 = không cho chọn tay)',
    unit: 'lượt',
    min: 0,
    max: 200,
  },
];
