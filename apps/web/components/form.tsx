'use client';

import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { useApi } from '../lib/use-api';
import { Select } from './select';

/** Hộp thoại nhập liệu dùng chung cho các form danh mục. */
export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className={`glass w-full ${wide ? 'max-w-3xl' : 'max-w-xl'} p-4 sm:p-5`}>
        <div className="mb-3 flex items-center gap-2">
          <h2 className="text-lg font-extrabold">{title}</h2>
          <button type="button" className="btn ml-auto !px-2 !py-1" onClick={onClose} aria-label="Đóng">
            <X size={15} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  full,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  full?: boolean;
}) {
  return (
    <label className={`block min-w-0 text-[13px] ${full ? 'sm:col-span-2' : ''}`}>
      {label}
      <div className="mt-1">{children}</div>
      {hint ? <span className="text-[11px] text-muted">{hint}</span> : null}
    </label>
  );
}

export function FormError({ text }: { text: string }) {
  return text ? (
    <p role="alert" className="mt-2 text-[13px] text-red-700 sm:col-span-2">
      {text}
    </p>
  ) : null;
}

export function FormActions({
  busy,
  onCancel,
  submit = 'Lưu',
}: {
  busy: boolean;
  onCancel: () => void;
  submit?: string;
}) {
  return (
    <div className="flex gap-2 pt-1 sm:col-span-2">
      <button type="submit" className="btn btn-accent" disabled={busy}>
        {busy ? 'Đang lưu…' : submit}
      </button>
      <button type="button" className="btn" onClick={onCancel}>
        Hủy
      </button>
    </div>
  );
}

export type OrgNode = {
  id: string;
  parentId: string | null;
  kind: 'company' | 'region' | 'branch';
  code: string;
  name: string;
  isActive: boolean;
  inScope: boolean;
};

/** Chi nhánh người dùng được quản lý (đủ điều kiện để gán nhân sự/mục tiêu). */
export function useBranches() {
  const { data } = useApi<OrgNode[]>('/api/org-units');
  const nodes = data ?? [];
  const regionName = new Map(nodes.map((n) => [n.id, n.name]));
  return nodes
    .filter((n) => n.kind === 'branch' && n.inScope && n.isActive)
    .map((n) => ({
      id: n.id,
      label: `${n.parentId ? (regionName.get(n.parentId) ?? '') + ' · ' : ''}${n.name}`,
    }));
}

export function BranchSelect({
  value,
  onChange,
  required,
}: {
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
}) {
  const branches = useBranches();
  return (
    <Select className="input" value={value} onChange={(e) => onChange(e.target.value)} required={required}>
      <option value="">— Chọn chi nhánh —</option>
      {branches.map((b) => (
        <option key={b.id} value={b.id}>
          {b.label}
        </option>
      ))}
    </Select>
  );
}
