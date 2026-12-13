'use client';

import { Select } from 'antd';
import { useEffect, useState } from 'react';
import { useApi } from '../lib/use-api';

type CustomerRow = { id: string; code?: string; name: string; shortName?: string | null; taxCode?: string | null };

/** Dòng chính = tên ngắn (nếu có) hoặc tên đầy đủ; phụ = tên đầy đủ · MST. */
export const customerLabel = (c: CustomerRow) => c.shortName || c.name;
const customerSub = (c: CustomerRow) =>
  [c.shortName && c.shortName !== c.name ? c.name : '', c.taxCode ? `MST ${c.taxCode}` : ''].filter(Boolean).join(' · ');

/**
 * Ô chọn khách hàng dùng chung: tên ngắn là dòng chính, tên đầy đủ + MST nhỏ bên dưới, xuống dòng thay vì cắt.
 * Gõ để tìm theo tên/tên ngắn/mã/MST (tìm phía máy chủ, đã lọc theo phạm vi quyền).
 * Dùng được như control của Form.Item (value = id khách hàng).
 */
export function CustomerPicker({
  value,
  onChange,
  placeholder = 'Gõ tên, tên ngắn hoặc MST để tìm',
  className,
  style,
  allowClear = true,
  excludeId,
}: {
  value?: string;
  onChange?: (id: string, label?: string) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  allowClear?: boolean;
  /** Ẩn một khách khỏi danh sách (ví dụ khách hiện tại khi chuyển mục tiêu). */
  excludeId?: string;
}) {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const res = useApi<{ items: CustomerRow[] }>(`/api/customers/list?pageSize=30&q=${encodeURIComponent(dq)}`);
  const items = (res.data?.items ?? []).filter((c) => c.id !== excludeId);
  const [picked, setPicked] = useState<CustomerRow | null>(null);
  const all = [...items];
  if (value && !all.some((c) => c.id === value)) {
    if (picked?.id === value) all.unshift(picked);
  }
  return (
    <Select
      showSearch
      allowClear={allowClear}
      filterOption={false}
      className={className ?? 'w-full'}
      style={style}
      value={value || undefined}
      placeholder={placeholder}
      onSearch={setQ}
      loading={res.loading}
      notFoundContent={res.loading ? 'Đang tìm…' : 'Không có khách hàng phù hợp'}
      options={all.map((c) => ({ value: c.id, label: customerLabel(c), row: c }))}
      popupMatchSelectWidth={false}
      styles={{ popup: { root: { minWidth: 380, maxWidth: 'min(600px, 92vw)' } } }}
      optionRender={(o) => {
        const c = (o.data as { row: CustomerRow }).row;
        const sub = customerSub(c);
        return (
          <div className="whitespace-normal leading-snug">
            <div className="font-medium">{customerLabel(c)}</div>
            {sub ? <div className="text-[12px] text-muted">{sub}</div> : null}
          </div>
        );
      }}
      onChange={(v, opt) => {
        const o = opt as { row?: CustomerRow } | undefined;
        setPicked(v && o?.row ? o.row : null);
        onChange?.(v ?? '', o?.row ? customerLabel(o.row) : undefined);
      }}
    />
  );
}
