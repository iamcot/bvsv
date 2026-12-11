'use client';

import { Building2 } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useApi } from '../lib/use-api';
import { withWorkUnit, workUnitOptions, type WorkUnitNode } from '@bvsv/shared';
import { useAuth } from './auth-provider';
import { Select } from './select';

/**
 * "Phạm vi làm việc": miền / chi nhánh người dùng đang lo. Mặc định là đơn vị của vai trò (admin chi nhánh →
 * chi nhánh mình, admin toàn hệ thống → tất cả), đổi ở đầu trang và nhớ theo trình duyệt. Các trang quản trị bọc
 * đường dẫn danh sách bằng `scoped(path)`, API thu hẹp scope theo `?workUnit=` (chỉ GET, không mở rộng quyền).
 */
type Ctx = {
  /** '' = toàn bộ phạm vi */
  unitId: string;
  setUnitId: (id: string) => void;
  options: { id: string; label: string }[];
  /** Tên đơn vị đang lọc, '' khi không lọc. */
  label: string;
  scoped: (path: string) => string;
};

const NONE: Ctx = { unitId: '', setUnitId: () => {}, options: [], label: '', scoped: (p) => p };
const WorkUnitCtx = createContext<Ctx>(NONE);

export function useWorkUnit(): Ctx {
  return useContext(WorkUnitCtx);
}

const ALL = 'all';

export function WorkUnitProvider({ children }: { children: ReactNode }) {
  const { me } = useAuth();
  const units = useApi<WorkUnitNode[]>('/api/org-units');
  const key = `bvsv.workUnit.${me.user.id}`;
  const [stored, setStored] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    try {
      setStored(localStorage.getItem(key));
    } catch {
      setStored(null);
    }
  }, [key]);

  const options = useMemo(() => workUnitOptions(units.data ?? []), [units.data]);
  const valid = new Set(options.map((o) => o.id));
  const wanted =
    stored === undefined ? '' : stored === null ? (me.homeUnitId ?? '') : stored === ALL ? '' : stored;
  // Chỉ lọc khi danh sách đơn vị đã có và đơn vị còn trong phạm vi (đổi quyền, đơn vị ngừng hoạt động…).
  const unitId = units.data && valid.has(wanted) ? wanted : '';

  const setUnitId = useCallback(
    (id: string) => {
      const v = id || ALL;
      setStored(v);
      try {
        localStorage.setItem(key, v);
      } catch {
        /* trình duyệt chặn lưu: chỉ giữ trong phiên */
      }
    },
    [key],
  );

  const value = useMemo<Ctx>(
    () => ({
      unitId,
      setUnitId,
      options,
      label: options.find((o) => o.id === unitId)?.name ?? '',
      scoped: (p: string) => withWorkUnit(p, unitId),
    }),
    [unitId, setUnitId, options],
  );
  return <WorkUnitCtx.Provider value={value}>{children}</WorkUnitCtx.Provider>;
}

/** Ô chọn ở đầu trang quản trị; ẩn khi phạm vi chỉ có một đơn vị (không có gì để lọc). */
export function WorkUnitPicker() {
  const { unitId, setUnitId, options } = useWorkUnit();
  if (options.length < 2) return null;
  return (
    <div
      className="flex min-w-0 items-center gap-1.5"
      title="Phạm vi làm việc: các trang chỉ hiện dữ liệu của đơn vị này"
    >
      <Building2 size={16} className="shrink-0 text-muted" />
      <Select
        className="input !h-9 !py-1 text-[13px]"
        value={unitId}
        onChange={(e) => setUnitId(e.target.value)}
        aria-label="Phạm vi làm việc"
      >
        <option value="">Tất cả đơn vị</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </Select>
    </div>
  );
}

/** Dòng nhắc nhỏ dưới tiêu đề trang khi đang lọc (PageHeader `scoped`). */
export function WorkUnitNote() {
  const { unitId, label, setUnitId } = useWorkUnit();
  if (!unitId) return null;
  return (
    <p className="mt-1 text-[12.5px] text-muted">
      Đang xem: <b className="text-ink">{label}</b> ·{' '}
      <button className="underline" onClick={() => setUnitId('')}>
        Xem tất cả
      </button>
    </p>
  );
}
