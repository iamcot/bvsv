'use client';

import { Select } from 'antd';
import { useEffect, useState } from 'react';
import { useApi } from '../lib/use-api';

type SiteRow = {
  id: string;
  code: string;
  name: string;
  customer?: { name: string; shortName?: string | null } | null;
};

const label = (s: SiteRow) => {
  const c = s.customer?.shortName || s.customer?.name;
  return `${c ? `${c} · ` : ''}${s.name} (${s.code})`;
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
}: {
  value?: string;
  onChange?: (id: string) => void;
  activeOnly?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [picked, setPicked] = useState<{ value: string; label: string } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const res = useApi<{ items: SiteRow[]; total?: number }>(
    `/api/sites?pageSize=30${activeOnly ? '&isActive=true' : ''}&q=${encodeURIComponent(dq)}`,
  );
  const options = (res.data?.items ?? []).map((s) => ({ value: s.id, label: label(s) }));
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
      onChange={(v, opt) => {
        const o = opt as { value?: string; label?: string } | undefined;
        setPicked(v && o?.label ? { value: v, label: o.label } : null);
        onChange?.(v ?? '');
      }}
    />
  );
}
