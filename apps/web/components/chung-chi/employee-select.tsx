'use client';

import { Select } from 'antd';
import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/auth';

type Opt = { value: string; label: string };

/** Chọn nhiều nhân viên: gõ từ 2 chữ để tìm theo tên hoặc mã (API đã lọc theo phạm vi quyền). */
export function EmployeeSelect({
  value,
  onChange,
  multiple = false,
  placeholder = 'Gõ tên hoặc mã nhân viên',
  style,
}: {
  value?: string | string[];
  onChange?: (v: string | string[]) => void;
  multiple?: boolean;
  placeholder?: string;
  style?: React.CSSProperties;
}) {
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState<Opt[]>([]);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    let alive = true;
    const t = setTimeout(() => {
      void (async () => {
        const res = await apiFetch(`/api/employees?pageSize=20&status=active&q=${encodeURIComponent(term)}`);
        if (!alive || !res.ok) return;
        const b = (await res.json()) as { items: { id: string; fullName: string; code: string }[] };
        setOpts(b.items.map((e) => ({ value: e.id, label: `${e.fullName} · ${e.code}` })));
      })();
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);
  return (
    <Select
      showSearch
      allowClear
      mode={multiple ? 'multiple' : undefined}
      value={value}
      onChange={onChange}
      onSearch={setQ}
      filterOption={false}
      options={opts}
      placeholder={placeholder}
      notFoundContent={q.trim().length < 2 ? 'Gõ ít nhất 2 chữ' : 'Không thấy'}
      style={{ width: '100%', ...style }}
    />
  );
}
