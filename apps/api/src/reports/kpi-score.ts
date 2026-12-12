/**
 * Điểm KPI chi nhánh trên thang 100 (D8, thuần, không đọc DB). 7 chỉ tiêu, mỗi chỉ tiêu có trọng số; chỉ tiêu chưa có
 * dữ liệu (`null`) bị bỏ ra và điểm quy đổi lại theo tổng trọng số còn lại, kèm `coverage` để người xem biết điểm dựa trên
 * bao nhiêu phần của bộ chỉ tiêu. Trọng số và ngưỡng là đề xuất ban đầu, chỉnh ở đây khi khách chốt.
 */
export interface KpiScoreInput {
  sites: number;
  staffingRate: number | null;
  onTimeRate: number | null;
  incidents: number | null;
  complaints: number | null;
  /** Điểm kiểm tra mục tiêu trung bình (0–100) trong kỳ; null = chưa kiểm tra lần nào. */
  inspectionAvg: number | null;
  /** Biên lợi nhuận (0–1); null = không có quyền xem hoặc chưa có doanh thu. */
  margin: number | null;
  /** Tỷ lệ nhân viên đang làm có chứng chỉ nghiệp vụ bảo vệ còn hạn; null = chưa có nhân viên. */
  certificateRate: number | null;
}

export type KpiCriterionKey =
  'staffing' | 'onTime' | 'incidents' | 'complaints' | 'inspection' | 'margin' | 'certificates';

export const KPI_CRITERIA: { key: KpiCriterionKey; label: string; weight: number; rule: string }[] = [
  { key: 'staffing', label: 'Đủ quân số', weight: 20, rule: 'Tỷ lệ suất có người / suất yêu cầu' },
  { key: 'onTime', label: 'Đúng giờ', weight: 15, rule: 'Ngày có mặt đúng giờ / tổng ngày có mặt' },
  {
    key: 'incidents',
    label: 'Sự cố an ninh',
    weight: 15,
    rule: 'Không sự cố = đủ điểm; mỗi mục tiêu một sự cố = 0 điểm',
  },
  {
    key: 'complaints',
    label: 'Phản ánh khách hàng',
    weight: 15,
    rule: 'Không phản ánh = đủ điểm; mỗi mục tiêu một phản ánh = 0 điểm',
  },
  {
    key: 'inspection',
    label: 'Kiểm tra mục tiêu',
    weight: 15,
    rule: 'Điểm kiểm tra trung bình trên thang 100',
  },
  { key: 'margin', label: 'Biên lợi nhuận', weight: 10, rule: 'Từ 15% trở lên đủ điểm, 0% trở xuống 0 điểm' },
  {
    key: 'certificates',
    label: 'Chứng chỉ nghiệp vụ',
    weight: 10,
    rule: 'Tỷ lệ nhân viên có chứng chỉ bảo vệ còn hạn',
  },
];

/** Biên lợi nhuận đạt mức này thì đủ điểm. */
export const MARGIN_FULL = 0.15;

export type KpiRating = 'excellent' | 'good' | 'pass' | 'poor';
export const KPI_RATING_LABEL: Record<KpiRating, string> = {
  excellent: 'Xuất sắc',
  good: 'Tốt',
  pass: 'Đạt',
  poor: 'Cần cải thiện',
};
/** Dưới mức này (phần trăm bộ chỉ tiêu có dữ liệu) thì chưa xếp loại, chỉ hiện điểm tạm. */
export const MIN_COVERAGE = 70;
/** Đủ quân số dưới mức này thì không được xếp trên "Cần cải thiện", dù các chỉ tiêu khác cao. */
export const STAFFING_FLOOR = 0.8;
export const UNRATED_LABEL = 'Chưa đủ dữ liệu';

export function kpiRating(score: number): KpiRating {
  return score >= 90 ? 'excellent' : score >= 80 ? 'good' : score >= 65 ? 'pass' : 'poor';
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Tỷ lệ đạt (0–1) của từng chỉ tiêu, null khi chưa có dữ liệu. */
export function criterionRatios(i: KpiScoreInput): Record<KpiCriterionKey, number | null> {
  const perSite = (n: number | null) => (n === null || i.sites <= 0 ? null : clamp(1 - n / i.sites));
  return {
    staffing: i.staffingRate === null ? null : clamp(i.staffingRate),
    onTime: i.onTimeRate === null ? null : clamp(i.onTimeRate),
    incidents: perSite(i.incidents),
    complaints: perSite(i.complaints),
    inspection: i.inspectionAvg === null ? null : clamp(i.inspectionAvg / 100),
    margin: i.margin === null ? null : clamp(i.margin / MARGIN_FULL),
    certificates: i.certificateRate === null ? null : clamp(i.certificateRate),
  };
}

export function scoreKpi(i: KpiScoreInput) {
  const ratios = criterionRatios(i);
  const items = KPI_CRITERIA.map((c) => {
    const r = ratios[c.key];
    return { key: c.key, label: c.label, weight: c.weight, points: r === null ? null : round1(r * c.weight) };
  });
  const have = items.filter((x) => x.points !== null);
  const weight = have.reduce((s, x) => s + x.weight, 0);
  const sum = have.reduce((s, x) => s + (x.points ?? 0), 0);
  const score = weight ? round1((sum / weight) * 100) : null;
  const staffing = ratios.staffing;
  /** Thiếu quân số là lỗi nặng nhất: chặn ở "Cần cải thiện", không để chỉ tiêu khác bù. */
  const gated = staffing !== null && staffing < STAFFING_FLOOR;
  const rated = score !== null && (gated || weight >= MIN_COVERAGE);
  const rating: KpiRating | null = !rated || score === null ? null : gated ? 'poor' : kpiRating(score);
  return {
    score,
    rating,
    ratingLabel: score === null ? null : rating ? KPI_RATING_LABEL[rating] : UNRATED_LABEL,
    /** Quân số dưới ngưỡng nên bị chặn xếp loại. */
    gated,
    /** Phần trăm trọng số có dữ liệu (100 = đủ bộ chỉ tiêu). */
    coverage: weight,
    items,
  };
}
