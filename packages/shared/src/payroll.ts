/**
 * Tính lương ước tính (thuần, không đọc DB). Tiền là số nguyên đồng, làm tròn từng khoản.
 *
 * - Đơn giá giờ: `monthly` = lương tháng / giờ chuẩn; `hourly` = đơn giá.
 * - Giờ trả lương thường = min(giờ công, giờ chuẩn); phần vượt giờ chuẩn là giờ làm thêm trả `overtimePercent`% đơn giá.
 * - Lương cơ bản: `monthly` = lương tháng × giờ thường / giờ chuẩn (nghỉ không đủ giờ thì trừ theo tỷ lệ); `hourly` = đơn giá × giờ thường.
 * - Ca đêm: giờ đêm × đơn giá × `nightPercent`% (phần cộng thêm). Ngày lễ: giờ làm × (hệ số lễ − 1) × đơn giá.
 * - Bảo hiểm tính trên lương tháng (chỉ `monthly`), phần nhân viên và phần doanh nghiệp theo %; chưa tính thuế TNCN.
 */
export type WageBasisCode = 'monthly' | 'hourly';

export interface WageTerms {
  basis: WageBasisCode;
  /** Lương tháng hoặc đơn giá giờ (đã áp mức riêng nếu có). */
  amount: number;
  standardHours: number;
  nightPercent: number;
  overtimePercent: number;
  insured: boolean;
}
export interface WorkTotals {
  workedMinutes: number;
  nightMinutes: number;
  /** Σ giờ làm ngày lễ × (hệ số − 1). */
  holidayExtraHours: number;
}
export interface InsuranceRates {
  employeePercent: number;
  employerPercent: number;
}
export const DEFAULT_INSURANCE: InsuranceRates = { employeePercent: 10.5, employerPercent: 21.5 };

export interface PayBreakdown {
  hourlyRate: number;
  regularHours: number;
  overtimeHours: number;
  basePay: number;
  overtimePay: number;
  nightPay: number;
  holidayPay: number;
  allowance: number;
  gross: number;
  employeeInsurance: number;
  employerInsurance: number;
  deduction: number;
  net: number;
}

const r = Math.round;
const r2 = (n: number) => Math.round(n * 100) / 100;

export function computePay(
  terms: WageTerms,
  work: WorkTotals,
  allowance = 0,
  deduction = 0,
  ins: InsuranceRates = DEFAULT_INSURANCE,
): PayBreakdown {
  const std = terms.standardHours > 0 ? terms.standardHours : 208;
  const hourlyRate = terms.basis === 'monthly' ? terms.amount / std : terms.amount;
  const hours = work.workedMinutes / 60;
  const regularHours = Math.min(hours, std);
  const overtimeHours = Math.max(0, hours - std);
  const basePay = r(
    terms.basis === 'monthly' ? (terms.amount * regularHours) / std : terms.amount * regularHours,
  );
  const overtimePay = r(overtimeHours * hourlyRate * (terms.overtimePercent / 100));
  const nightPay = r((work.nightMinutes / 60) * hourlyRate * (terms.nightPercent / 100));
  const holidayPay = r(work.holidayExtraHours * hourlyRate);
  const gross = basePay + overtimePay + nightPay + holidayPay + allowance;
  const insBase = terms.insured && terms.basis === 'monthly' ? terms.amount : 0;
  const employeeInsurance = r((insBase * ins.employeePercent) / 100);
  const employerInsurance = r((insBase * ins.employerPercent) / 100);
  return {
    hourlyRate: r2(hourlyRate),
    regularHours: r2(regularHours),
    overtimeHours: r2(overtimeHours),
    basePay,
    overtimePay,
    nightPay,
    holidayPay,
    allowance,
    gross,
    employeeInsurance,
    employerInsurance,
    deduction,
    net: gross - employeeInsurance - deduction,
  };
}

/**
 * Chia một khoản tiền theo giờ công tại từng mục tiêu; phần dư do làm tròn dồn vào mục tiêu nhiều giờ nhất
 * để tổng các phần luôn bằng khoản gốc.
 */
export function allocateByMinutes(total: number, minutes: Record<string, number>): Record<string, number> {
  const ids = Object.keys(minutes).filter((k) => (minutes[k] ?? 0) > 0);
  const sum = ids.reduce((n, k) => n + (minutes[k] ?? 0), 0);
  const out: Record<string, number> = {};
  if (!sum || !total) return out;
  let given = 0;
  let top = ids[0] as string;
  for (const k of ids) {
    out[k] = Math.trunc((total * (minutes[k] ?? 0)) / sum);
    given += out[k] as number;
    if ((minutes[k] ?? 0) > (minutes[top] ?? 0)) top = k;
  }
  out[top] = (out[top] ?? 0) + (total - given);
  return out;
}

export interface CostGroups {
  salary: number;
  allowance: number;
  insurance: number;
  equipment: number;
  management: number;
  /** Chi phí văn phòng chi nhánh phân bổ theo số bảo vệ. */
  office: number;
  other: number;
}
export const COST_GROUP_LABEL: Record<keyof CostGroups, string> = {
  salary: 'Lương',
  allowance: 'Phụ cấp',
  insurance: 'Bảo hiểm (doanh nghiệp)',
  equipment: 'Trang bị, đồng phục',
  management: 'Quản lý (cố định/bảo vệ)',
  office: 'Văn phòng chi nhánh (phân bổ)',
  other: 'Khác',
};
export const emptyCosts = (): CostGroups => ({
  salary: 0,
  allowance: 0,
  insurance: 0,
  equipment: 0,
  management: 0,
  office: 0,
  other: 0,
});
export const totalCost = (c: CostGroups) => Object.values(c).reduce((n, v) => n + v, 0);

/** Lợi nhuận quản trị và biên lợi nhuận (null khi không có doanh thu). */
export function profitOf(revenue: number, cost: number) {
  const profit = revenue - cost;
  return { profit, margin: revenue > 0 ? Math.round((profit / revenue) * 1000) / 1000 : null };
}
