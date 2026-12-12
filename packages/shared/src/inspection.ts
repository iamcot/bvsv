/** Kiểm tra mục tiêu (D4): checklist chuẩn và cách tính điểm. */
export interface InspectionCriterion {
  key: string;
  label: string;
  /** Trọng số; tổng các tiêu chí = 100. */
  weight: number;
}

export const INSPECTION_CRITERIA: readonly InspectionCriterion[] = [
  { key: 'headcount', label: 'Quân số đủ theo định biên, đúng người, đúng vị trí', weight: 20 },
  { key: 'uniform', label: 'Đồng phục, phù hiệu, tác phong, thái độ phục vụ', weight: 15 },
  {
    key: 'equipment',
    label: 'Trang thiết bị (bộ đàm, đèn pin, dụng cụ hỗ trợ) đầy đủ, hoạt động',
    weight: 10,
  },
  { key: 'logbook', label: 'Sổ giao ca, sổ theo dõi người và phương tiện ra vào ghi đầy đủ', weight: 10 },
  { key: 'procedure', label: 'Thực hiện đúng quy trình gác, kiểm soát ra vào', weight: 15 },
  { key: 'fire_safety', label: 'Phương tiện PCCC, lối thoát hiểm, phương án xử lý sự cố', weight: 10 },
  {
    key: 'alertness',
    label: 'Tỉnh táo, không ngủ gật, không bỏ vị trí, không dùng chất kích thích',
    weight: 15,
  },
  { key: 'customer', label: 'Phản hồi của khách hàng tại mục tiêu', weight: 5 },
];

export const INSPECTION_CRITERION_BY_KEY = new Map(INSPECTION_CRITERIA.map((c) => [c.key, c]));

/** passed: true đạt, false không đạt, null không áp dụng (bỏ khỏi mẫu số). Trả điểm thang 100, 2 chữ số. */
export function inspectionScore(items: readonly { weight: number; passed: boolean | null }[]): number {
  const applicable = items.filter((i) => i.passed !== null);
  const total = applicable.reduce((s, i) => s + i.weight, 0);
  if (total === 0) return 0;
  const got = applicable.reduce((s, i) => s + (i.passed ? i.weight : 0), 0);
  return Math.round((got / total) * 10000) / 100;
}

/** Xếp loại theo điểm: >=90 Tốt, >=75 Khá, >=60 Đạt, còn lại Yếu. */
export function inspectionGrade(score: number): 'good' | 'fair' | 'pass' | 'poor' {
  return score >= 90 ? 'good' : score >= 75 ? 'fair' : score >= 60 ? 'pass' : 'poor';
}
