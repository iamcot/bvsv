/** Gợi ý người để điều động: ưu tiên người rảnh, gần mục tiêu (trong bán kính), cùng chi nhánh, cùng miền. */
export type CandidateState = 'free' | 'busy' | 'dispatched';

export interface RankInput {
  fullName: string;
  branchId: string;
  regionId: string | null;
  /** Khoảng cách từ mục tiêu đang làm tới mục tiêu cần người (km); null nếu thiếu tọa độ. */
  distanceKm: number | null;
  state: CandidateState;
}

/** 0 = trong bán kính, 1 = cùng chi nhánh, 2 = cùng miền, 3 = nơi khác. */
export function candidateTier(
  c: Pick<RankInput, 'branchId' | 'regionId' | 'distanceKm'>,
  target: { branchId: string; regionId: string | null },
  radiusKm: number,
): 0 | 1 | 2 | 3 {
  if (c.distanceKm !== null && c.distanceKm <= radiusKm) return 0;
  if (c.branchId === target.branchId) return 1;
  if (target.regionId && c.regionId === target.regionId) return 2;
  return 3;
}

const STATE_ORDER: Record<CandidateState, number> = { free: 0, busy: 1, dispatched: 2 };

export function rankCandidates<T extends RankInput>(
  list: T[],
  target: { branchId: string; regionId: string | null },
  radiusKm: number,
): (T & { tier: 0 | 1 | 2 | 3 })[] {
  return list
    .map((c) => ({ ...c, tier: candidateTier(c, target, radiusKm) }))
    .sort(
      (a, b) =>
        STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
        a.tier - b.tier ||
        (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) ||
        a.fullName.localeCompare(b.fullName, 'vi'),
    );
}
