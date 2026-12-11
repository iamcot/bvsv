/**
 * "Phạm vi làm việc" trên web quản trị (lọc sẵn miền / chi nhánh). Hàm thuần, dùng ở apps/web.
 */
export interface WorkUnitNode {
  id: string;
  parentId: string | null;
  kind: 'company' | 'region' | 'branch';
  name: string;
  isActive?: boolean;
  /** Đơn vị nằm trong phạm vi quản lý (vai trò cấp đơn vị). */
  inScope?: boolean;
}

export interface WorkUnitOption {
  id: string;
  name: string;
  /** Tên hiển thị trong ô chọn: miền viết hoa thường, chi nhánh thụt vào. */
  label: string;
}

/**
 * Đơn vị chọn được: miền và chi nhánh trong phạm vi, đang hoạt động, theo cây (miền rồi các chi nhánh của nó).
 * Gốc công ty không có trong danh sách (= "Tất cả").
 */
export function workUnitOptions(units: readonly WorkUnitNode[]): WorkUnitOption[] {
  const usable = units.filter((u) => u.kind !== 'company' && u.inScope !== false && u.isActive !== false);
  const byName = (a: WorkUnitNode, b: WorkUnitNode) => a.name.localeCompare(b.name, 'vi');
  const ids = new Set(usable.map((u) => u.id));
  const out: WorkUnitOption[] = [];
  const regions = usable.filter((u) => u.kind === 'region').sort(byName);
  for (const r of regions) {
    out.push({ id: r.id, name: r.name, label: r.name });
    for (const b of usable.filter((u) => u.kind === 'branch' && u.parentId === r.id).sort(byName))
      out.push({ id: b.id, name: b.name, label: `— ${b.name}` });
  }
  // Chi nhánh mà miền cha không nằm trong phạm vi (vd. hành chính 2 chi nhánh).
  for (const b of usable
    .filter((u) => u.kind === 'branch' && !(u.parentId && ids.has(u.parentId)))
    .sort(byName))
    out.push({ id: b.id, name: b.name, label: b.name });
  return out;
}

/** Thêm `workUnit=` vào đường dẫn API (giữ query sẵn có); unitId rỗng thì trả nguyên. */
export function withWorkUnit(path: string, unitId: string): string {
  if (!unitId) return path;
  return `${path}${path.includes('?') ? '&' : '?'}workUnit=${encodeURIComponent(unitId)}`;
}
