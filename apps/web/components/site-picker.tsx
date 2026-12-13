'use client';

import { Select } from 'antd';
import { useEffect, useState } from 'react';
import { useApi } from '../lib/use-api';
import { useWorkUnit } from './work-unit';

type SiteRow = {
  id: string;
  code: string;
  name: string;
  customer?: { name: string; shortName?: string | null } | null;
};

export const siteLabel = (s: SiteRow) => {
  const c = s.customer?.shortName || s.customer?.name;
  return `${s.name} (${s.code})${c ? ` · ${c}` : ''}`;
};

/**
 * Ô chọn mục tiêu dùng chung: gõ để tìm theo tên/mã/địa chỉ/khách hàng, tìm phía máy chủ
 * (đã lọc theo phạm vi quyền), mỗi lần tải 30 kết quả nên không bị cắt ở số lượng cố định.
 * Dùng được như control của Form.Item (value = id mục tiêu).
 */
export function SitePicker({
  value,
  onChange,
  activeOnly = true,
  placeholder = 'Gõ tên, mã hoặc khách hàng để tìm',
  className,
  scoped = false,
}: {
  value?: string;
  onChange?: (id: string, label?: string) => void;
  activeOnly?: boolean;
  placeholder?: string;
  className?: string;
  /** true: thu hẹp theo "Phạm vi làm việc" của trang quản trị. */
  scoped?: boolean;
}) {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [picked, setPicked] = useState<{ value: string; label: string } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const { scoped: scope } = useWorkUnit();
  const path = `/api/sites?pageSize=30${activeOnly ? '&isActive=true' : ''}&q=${encodeURIComponent(dq)}`;
  const res = useApi<{ items: SiteRow[]; total?: number }>(scoped ? scope(path) : path);
  const known = (res.data?.items ?? []).some((s) => s.id === value) || picked?.value === value;
  // Giá trị có sẵn (mở từ liên kết, nhớ trước đó) chưa nằm trong kết quả: tải tên riêng.
  const one = useApi<SiteRow>(value && !known ? `/api/sites/${value}` : null);
  const options = (res.data?.items ?? []).map((s) => ({ value: s.id, label: siteLabel(s) }));
  if (value && !options.some((o) => o.value === value) && one.data?.id === value)
    options.unshift({ value, label: siteLabel(one.data) });
  if (picked && value === picked.value && !options.some((o) => o.value === picked.value)) options.unshift(picked);
  return (
    <Select
      showSearch
      allowClear
      filterOption={false}
      className={className ?? 'w-full'}
      value={value || undefined}
      placeholder={placeholder}
      onSearch={setQ}
      loading={res.loading}
      notFoundContent={res.loading ? 'Đang tìm…' : 'Không có mục tiêu phù hợp'}
      options={options}
      popupMatchSelectWidth={false}
      styles={{ popup: { root: { minWidth: 360, maxWidth: 'min(560px, 92vw)' } } }}
      optionRender={(o) => {
        const [main, ...rest] = String(o.label).split(' · ');
        return (
          <div className="whitespace-normal leading-snug">
            <div className="font-medium">{main}</div>
            {rest.length ? <div className="text-[12px] text-muted">{rest.join(' · ')}</div> : null}
          </div>
        );
      }}
      onChange={(v, opt) => {
        const o = opt as { value?: string; label?: string } | undefined;
        setPicked(v && o?.label ? { value: v, label: o.label } : null);
        onChange?.(v ?? '', o?.label);
      }}
    />
  );
}
