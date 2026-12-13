'use client';

import { useMemo, useState } from 'react';
import { useApi } from '../../lib/use-api';
import type { MoveKind, TreeGroup } from './customer-tree-dialogs';

export type ParentOption = { value: string; label: string };

/** Nơi có thể chuyển tới: mục tiêu → chi nhánh/khách (`customer:<id>` = chưa gán chi nhánh); chi nhánh → khách; khách → nhóm. */
export function parentOptions(kind: MoveKind, groups: TreeGroup[]): ParentOption[] {
  const customers = groups.flatMap((g) => g.customers);
  if (kind === 'customer')
    return [
      { value: '', label: '(Không thuộc nhóm nào)' },
      ...groups.filter((g) => g.id).map((g) => ({ value: g.id!, label: g.name! })),
    ];
  if (kind === 'branch') return customers.map((c) => ({ value: c.id, label: c.name }));
  return customers.flatMap((c) => [
    { value: `customer:${c.id}`, label: `${c.name} › (chưa gán chi nhánh)` },
    ...c.branches.map((b) => ({ value: b.id, label: `${c.name} › ${b.name}` })),
  ]);
}

/** Gọi API di chuyển; trả lỗi (hoặc null). Dùng chung với MoveDialog. */
export const moveBody = (kind: MoveKind, ids: string[], to: string) => ({
  kind,
  ids,
  to: to === '' ? null : to,
});

/** Chọn node cha mới trong form sửa (có ô lọc theo tên khi danh sách dài). */
export function ParentSelect({
  kind,
  value,
  onChange,
  label,
}: {
  kind: MoveKind;
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const tree = useApi<TreeGroup[]>('/api/customer-tree');
  const [q, setQ] = useState('');
  const all = useMemo(() => parentOptions(kind, tree.data ?? []), [kind, tree.data]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return all.filter((o) => o.value === value || !t || o.label.toLowerCase().includes(t));
  }, [all, q, value]);
  return (
    <div className="block min-w-0 sm:col-span-2">
      <span className="mb-2 block text-[14px] leading-[22px]">{label}</span>
      {all.length > 8 ? (
        <input
          className="input mb-2"
          placeholder="Gõ để lọc…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      ) : null}
      <select
        className="input"
        value={value}
        disabled={!tree.data}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
      >
        {!tree.data ? <option value={value}>Đang tải…</option> : null}
        {shown.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="mt-1 block text-[12px] text-faint">
        Đổi nơi này để di chuyển cả node (kèm mục tiêu, hợp đồng, định biên đi theo).
      </span>
    </div>
  );
}
