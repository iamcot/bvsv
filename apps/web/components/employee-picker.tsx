'use client';

import { useEffect, useState } from 'react';
import { useApi } from '../lib/use-api';

export type EmployeeOption = { id: string; fullName: string; code?: string; orgUnit?: { name: string };
  assignments?: { site: { customer?: { name: string } } }[];
};

/** Khách hàng đang được gán (tên các khách hàng của mục tiêu hiện tại). */
export function customerLabel(e: EmployeeOption): string {
  const names = (e.assignments ?? []).map((a) => a.site.customer?.name).filter((n): n is string => !!n);
  return [...new Set(names)].join(', ') || e.orgUnit?.name || '';
}

/** Ô tìm và chọn nhân sự (gõ ít nhất 2 chữ, không cần dấu phía người dùng: API tìm theo tên hoặc mã). */
export function EmployeePicker({
  value,
  onChange,
  label = 'Nhân viên',
}: {
  value: EmployeeOption | null;
  onChange: (e: EmployeeOption | null) => void;
  label?: string;
}) {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const res = useApi<{ items: EmployeeOption[] }>(
    !value && dq.length >= 2 ? `/api/employees?pageSize=15&status=active&q=${encodeURIComponent(dq)}` : null,
  );

  if (value) {
    return (
      <div className="text-[14px]">
        {label}
        <div className="mt-1 flex items-center gap-2 rounded-md border border-[var(--c-line)] bg-surface/60 px-3 py-2">
          <b>{value.fullName}</b>
          {customerLabel(value) ? <span className="text-muted">· {customerLabel(value)}</span> : null}
          <button type="button" className="ml-auto text-xs underline" onClick={() => onChange(null)}>
            Bỏ chọn
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="text-[14px]">
      <label>
        {label} (tìm theo tên hoặc mã, từ 2 chữ)
        <input className="input mt-1" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {dq.length >= 2 ? (
        <ul className="mt-1 max-h-44 overflow-y-auto rounded-md border border-[var(--c-line)] bg-surface">
          {res.loading ? <li className="px-3 py-2 text-muted">Đang tìm…</li> : null}
          {(res.data?.items ?? []).map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-brand-500/15"
                onClick={() => onChange(e)}
              >
                <b>{e.fullName}</b>
                {customerLabel(e) ? <span className="text-muted">· {customerLabel(e)}</span> : null}
              </button>
            </li>
          ))}
          {!res.loading && res.data && res.data.items.length === 0 ? (
            <li className="px-3 py-2 text-muted">Không thấy nhân viên phù hợp trong phạm vi của bạn.</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
