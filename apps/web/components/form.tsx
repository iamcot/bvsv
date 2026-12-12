'use client';

import { Alert, Button, Modal as AntModal } from 'antd';
import type { ReactNode } from 'react';
import { useApi } from '../lib/use-api';
import { Select } from './select';

/** Hộp thoại nhập liệu dùng chung cho các form danh mục (antd Modal, nút lưu nằm trong form con). */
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
  return (
    <AntModal
      open
      title={title}
      onCancel={onClose}
      footer={null}
      width={wide ? 820 : 560}
      destroyOnHidden
      centered={false}
    >
      <div className="pt-2">{children}</div>
    </AntModal>
  );
}

/** Ô của form: nhãn trên, như antd Form layout dọc. */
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
    <label className={`block min-w-0 ${full ? 'sm:col-span-2' : ''}`}>
      <span className="mb-2 block text-[14px] leading-[22px]">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[12px] text-faint">{hint}</span> : null}
    </label>
  );
}

export function FormError({ text }: { text: string }) {
  return text ? (
    <Alert
      role="alert"
      type="error"
      showIcon
      title={text}
      className="sm:col-span-2"
      style={{ marginTop: 8 }}
    />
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
    <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
      <Button onClick={onCancel}>Hủy</Button>
      <Button type="primary" htmlType="submit" loading={busy}>
        {submit}
      </Button>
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
