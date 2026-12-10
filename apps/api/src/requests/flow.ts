export interface FlowStep {
  /** Mã vai trò duyệt ở bước này (hr_branch, hr_head, leadership...). `admin` duyệt thay mọi bước. */
  role: string;
  /** Chỉ cần bước này khi đơn được lập sau ngày công quá N ngày. */
  ifAgeDaysOver?: number;
}

export const DEFAULT_STEPS: FlowStep[] = [{ role: 'hr_branch' }, { role: 'hr_head', ifAgeDaysOver: 3 }];

/** Các bước thực sự áp dụng cho một đơn, theo tuổi của đơn (số ngày từ ngày công đến ngày lập). */
export function resolveSteps(steps: FlowStep[], ageDays: number): FlowStep[] {
  const out = steps.filter((s) => s.ifAgeDaysOver === undefined || ageDays > s.ifAgeDaysOver);
  return out.length ? out : steps.slice(0, 1);
}

/** Số ngày giữa hai ngày YYYY-MM-DD (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400_000);
}

/**
 * Người dùng duyệt được bước này khi có vai trò trùng mã bước (hoặc là admin) tại một đơn vị
 * là tổ tiên hoặc chính đơn vị của nhân viên.
 */
export function canApproveStep(
  roles: { code: string; orgUnitId: string }[],
  step: FlowStep,
  employeeUnitId: string,
  parentOf: ReadonlyMap<string, string | null>,
): boolean {
  const ancestors = new Set<string>();
  for (let u: string | null | undefined = employeeUnitId; u && !ancestors.has(u); u = parentOf.get(u))
    ancestors.add(u);
  return roles.some((r) => (r.code === 'admin' || r.code === step.role) && ancestors.has(r.orgUnitId));
}
