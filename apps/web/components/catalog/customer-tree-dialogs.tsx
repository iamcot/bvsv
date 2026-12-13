'use client';

import { useState, type FormEvent } from 'react';
import { sendJson } from '../../lib/use-api';
import { Field, FormActions, FormError, Modal } from '../form';

export type TreeSite = {
  id: string;
  code: string;
  name: string;
  address: string | null;
  isActive: boolean;
  canDelete?: boolean;
  radiusM: number;
  isSingleGuard: boolean;
  plannedPosts: number | null;
  plannedGuards: number | null;
  unit: string;
};
export type TreeBranch = {
  id: string;
  code: string;
  name: string;
  kind: 'head_office' | 'branch';
  contracts: number;
  canDelete?: boolean;
  sites: TreeSite[];
};
export type TreeCustomer = {
  id: string;
  code: string;
  name: string;
  shortName: string | null;
  taxCode: string | null;
  contracts: number;
  canDelete?: boolean;
  looseSites: TreeSite[];
  branches: TreeBranch[];
};
export type TreeGroup = { id: string | null; name: string | null; customers: TreeCustomer[] };
export type MoveKind = 'site' | 'branch' | 'customer';

/** Tạo, đổi tên hoặc xóa nhóm khách hàng. */
export function GroupDialog({
  group,
  onClose,
  onSaved,
}: {
  group?: { id: string; name: string; customers: number };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(group?.name ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const error = group
      ? await sendJson('PATCH', `/api/customer-groups/${group.id}`, { name })
      : await sendJson('POST', '/api/customer-groups', { name });
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }
  async function remove() {
    if (!group) return;
    setBusy(true);
    const error = await sendJson('DELETE', `/api/customer-groups/${group.id}`);
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }
  return (
    <Modal title={group ? 'Sửa nhóm khách hàng' : 'Thêm nhóm khách hàng'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3">
        <Field label="Tên nhóm" hint="Ví dụ cả hệ thống ngân hàng VietinBank. Nhóm chỉ có tên.">
          <input
            className="input mt-1"
            required
            maxLength={191}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <FormError text={err} />
        <FormActions busy={busy} onCancel={onClose} submit="Lưu" />
        {group && group.customers === 0 ? (
          <button type="button" className="btn text-danger" onClick={remove} disabled={busy}>
            Xóa nhóm
          </button>
        ) : null}
      </form>
    </Modal>
  );
}

type Target = { value: string; label: string };

/** Chọn nơi chuyển rồi gọi API di chuyển. Mục tiêu → chi nhánh/khách; chi nhánh → khách; khách → nhóm. */
export function MoveDialog({
  kind,
  ids,
  groups,
  onClose,
  onSaved,
}: {
  kind: MoveKind;
  ids: string[];
  groups: TreeGroup[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [to, setTo] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const customers = groups.flatMap((g) => g.customers);
  const targets: Target[] =
    kind === 'customer'
      ? [
          { value: '', label: '(Không thuộc nhóm nào)' },
          ...groups.filter((g) => g.id).map((g) => ({ value: g.id!, label: g.name! })),
        ]
      : kind === 'branch'
        ? customers.map((c) => ({ value: c.id, label: c.name }))
        : customers.flatMap((c) => [
            { value: `customer:${c.id}`, label: `${c.name} › (chưa gán chi nhánh)` },
            ...c.branches.map((b) => ({ value: b.id, label: `${c.name} › ${b.name}` })),
          ]);
  const what = kind === 'site' ? 'mục tiêu' : kind === 'branch' ? 'chi nhánh' : 'khách hàng';
  const hint =
    kind === 'branch'
      ? 'Chi nhánh đi kèm mọi mục tiêu và hợp đồng của nó.'
      : kind === 'site'
        ? 'Chỉ mục tiêu đổi chỗ; hợp đồng, lịch ca, lượt chấm và định biên giữ nguyên.'
        : 'Khách hàng giữ nguyên mục tiêu và hợp đồng.';
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const error = await sendJson('POST', '/api/customer-tree/move', {
      kind,
      ids,
      to: to === '' && kind !== 'customer' ? null : to === '' ? null : to,
    });
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }
  return (
    <Modal title={`Di chuyển ${ids.length} ${what}`} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3">
        <Field label="Chuyển tới" hint={hint}>
          <select
            className="input mt-1"
            required={kind !== 'customer'}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          >
            {kind !== 'customer' ? <option value="">Chọn nơi chuyển…</option> : null}
            {targets.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
        <FormError text={err} />
        <FormActions busy={busy} onCancel={onClose} submit="Di chuyển" />
      </form>
    </Modal>
  );
}
