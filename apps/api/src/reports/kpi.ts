/**
 * KPI theo chi nhánh (thuần, không đọc DB): tỷ lệ đủ quân số, tỷ lệ đúng giờ, số sự cố, số khiếu nại.
 *
 * - Đủ quân số: lấy từ `buildSummary` (suất = mục tiêu × ca × ngày), chỉ tính suất đã chốt công (`closedRate`) để ca chưa chốt không bị tính là vắng; `null` khi chưa có định biên hoặc chưa suất nào chốt.
 * - Đúng giờ: ngày có mặt đúng giờ (ok) / tổng ngày có mặt (ok, muộn, thiếu chấm); `null` khi chưa có ngày nào.
 * - Sự cố, khiếu nại: `null` khi hệ thống chưa ghi nhận nguồn dữ liệu (chưa có module D4), khác với 0 (có nguồn, không có ca nào).
 */
import type { Summary } from './summary.js';

export interface PunctualityGroup {
  siteId: string;
  status: string;
  count: number;
}
export interface CountBySite {
  siteId: string;
  count: number;
}
export interface KpiInput {
  summary: Summary;
  punctuality: PunctualityGroup[];
  /** `null` = chưa có nguồn dữ liệu. */
  incidents: CountBySite[] | null;
  complaints: CountBySite[] | null;
}

export interface BranchKpi {
  id: string;
  code: string;
  name: string;
  sites: number;
  staffingRate: number | null;
  required: number;
  filled: number;
  onTimeRate: number | null;
  attended: number;
  late: number;
  incidents: number | null;
  complaints: number | null;
}

const ATTENDED = new Set(['ok', 'late', 'missing_in', 'missing_out']);
const rate = (num: number, den: number) => (den ? Math.round((num / den) * 1000) / 1000 : null);

export function buildKpi(input: KpiInput) {
  const branchOf = new Map(input.summary.bySite.map((s) => [s.id, s.branchId]));
  type Acc = { ontime: number; attended: number; late: number; incidents: number; complaints: number };
  const acc = new Map<string, Acc>();
  const get = (b: string) => {
    let a = acc.get(b);
    if (!a) acc.set(b, (a = { ontime: 0, attended: 0, late: 0, incidents: 0, complaints: 0 }));
    return a;
  };
  for (const g of input.punctuality) {
    const b = branchOf.get(g.siteId);
    if (!b || !ATTENDED.has(g.status)) continue;
    const a = get(b);
    a.attended += g.count;
    if (g.status === 'ok') a.ontime += g.count;
    if (g.status === 'late') a.late += g.count;
  }
  for (const g of input.incidents ?? []) {
    const b = branchOf.get(g.siteId);
    if (b) get(b).incidents += g.count;
  }
  for (const g of input.complaints ?? []) {
    const b = branchOf.get(g.siteId);
    if (b) get(b).complaints += g.count;
  }

  const branches: BranchKpi[] = input.summary.byBranch.map((b) => {
    const a = acc.get(b.id) ?? { ontime: 0, attended: 0, late: 0, incidents: 0, complaints: 0 };
    return {
      id: b.id,
      code: b.code,
      name: b.name,
      sites: b.sites,
      staffingRate: b.closedRate,
      required: b.required,
      filled: b.filled,
      onTimeRate: rate(a.ontime, a.attended),
      attended: a.attended,
      late: a.late,
      incidents: input.incidents ? a.incidents : null,
      complaints: input.complaints ? a.complaints : null,
    };
  });

  const sum = (f: (b: BranchKpi) => number) => branches.reduce((n, b) => n + f(b), 0);
  const attended = sum((b) => b.attended);
  const ontime = branches.reduce(
    (n, b) => n + (b.onTimeRate === null ? 0 : Math.round(b.onTimeRate * b.attended)),
    0,
  );
  return {
    from: input.summary.from,
    to: input.summary.to,
    totals: {
      staffingRate: input.summary.totals.closedRate,
      onTimeRate: rate(ontime, attended),
      incidents: input.incidents ? sum((b) => b.incidents ?? 0) : null,
      complaints: input.complaints ? sum((b) => b.complaints ?? 0) : null,
    },
    hasIncidentData: input.incidents !== null,
    hasComplaintData: input.complaints !== null,
    branches,
  };
}
export type Kpi = ReturnType<typeof buildKpi>;
