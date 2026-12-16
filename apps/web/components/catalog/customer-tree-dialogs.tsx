'use client';

import { useState, type FormEvent } from 'react';
import { sendJson, useApi } from '../../lib/use-api';
import { Field, FormActions, FormError, Modal } from '../form';
import { moveBody, parentOptions } from './parent-select';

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
  unitId: string;
  unitCode: string;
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
export type TreeGroup = {
  id: string | null;
  name: string | null;
  shortCode?: string | null;
  customers: TreeCustomer[];
};
export type MoveKind = 'site' | 'branch' | 'customer';

/** Tạo, đổi tên hoặc xóa nhóm khách hàng. */
export function GroupDialog({
  group,
  onClose,
  onSaved,
}: {
  group?: { id: string; name: string; shortCode?: string | null; customers: number };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(group?.name ?? '');
  const [shortCode, setShortCode] = useState(group?.shortCode ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const error = group
      ? await sendJson('PATCH', `/api/customer-groups/${group.id}`, { name, shortCode: shortCode.trim() || null })
      : await sendJson('POST', '/api/customer-groups', { name, shortCode: shortCode.trim() || null });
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
        <Field label="Mã ngắn" hint="3 chữ cái, nằm trong mã mục tiêu mới, ví dụ VTB cho VietinBank.">
          <input
            className="input mt-1"
            maxLength={3}
            pattern="[A-Za-z]{3}"
            value={shortCode}
            onChange={(e) => setShortCode(e.target.value.toUpperCase())}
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
  const targets: Target[] = parentOptions(kind, groups);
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
    const error = await sendJson('POST', '/api/customer-tree/move', moveBody(kind, ids, to));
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

export type DeleteKind = 'group' | 'customer' | 'branch' | 'site';
type DeletePreview = {
  kind: DeleteKind;
  confirmText: string;
  name: string;
  nodes: { groups: number; customers: number; branches: number; sites: number };
  contracts: { id: string; number: string; status: string; customerName: string }[];
  items: { label: string; rows: number; unassign?: boolean }[];
  blockers: string[];
  canDelete: boolean;
};
const KIND_LABEL: Record<DeleteKind, string> = {
  group: 'nhóm khách hàng',
  customer: 'khách hàng',
  branch: 'chi nhánh khách',
  site: 'mục tiêu',
};

/**
 * Xóa node bất kỳ của cây kèm dữ liệu con (chỉ admin). Còn liên kết hợp đồng thì chỉ liệt kê hợp đồng (mở tab mới),
 * không xóa. Ngược lại hiện số lượng sẽ xóa, chặn nếu đã chấm công/chốt công, gõ lại mã (nhóm: tên) để xác nhận.
 */
export function DeleteNodeDialog({
  kind,
  id,
  name,
  onClose,
  onSaved,
}: {
  kind: DeleteKind;
  id: string;
  name: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const preview = useApi<DeletePreview>(`/api/customer-tree/${kind}/${id}/delete-preview`);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const p = preview.data;
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const error = await sendJson('POST', `/api/customer-tree/${kind}/${id}/delete`, { confirm: text });
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }
  const sub = p
    ? [
        p.nodes.customers && kind === 'group' ? `${p.nodes.customers} khách hàng` : '',
        p.nodes.branches && kind !== 'branch' ? `${p.nodes.branches} chi nhánh` : '',
        p.nodes.sites && kind !== 'site' ? `${p.nodes.sites} mục tiêu` : '',
      ].filter(Boolean)
    : [];
  return (
    <Modal title={`Xóa ${KIND_LABEL[kind]}: ${name}`} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3">
        {preview.error ? <FormError text={preview.error} /> : null}
        {!p && !preview.error ? (
          <div className="text-sm text-faint">Đang kiểm tra dữ liệu liên quan...</div>
        ) : null}
        {p && p.contracts.length ? (
          <div className="text-sm text-danger">
            <b>Không xóa được: còn liên kết {p.contracts.length} hợp đồng.</b> Mở từng hợp đồng, gỡ mục tiêu
            (nút Xóa ở dòng mục tiêu) hoặc thanh lý/xóa hợp đồng rồi quay lại.
            <ul className="ml-4 mt-1 list-disc text-ink-text">
              {p.contracts.map((c) => (
                <li key={c.id}>
                  <a
                    className="text-brand-600 underline"
                    href={`/quan-tri/hop-dong/${c.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {c.number}
                  </a>{' '}
                  <span className="text-muted">
                    · {c.customerName} · {c.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {p && p.blockers.length ? (
          <div className="text-sm text-danger">
            <b>Không xóa được:</b>
            <ul className="ml-4 list-disc">
              {p.blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {p && p.canDelete ? (
          <>
            <div className="text-sm">
              Sẽ xóa {KIND_LABEL[kind]} <b>{p.name}</b>
              {sub.length ? ` cùng ${sub.join(', ')}` : ''} và dữ liệu sau. Nhân viên/tài khoản chỉ bị gỡ khỏi
              mục tiêu, không bị xóa. Không hoàn tác được.
            </div>
            <ul className="ml-4 list-disc text-sm">
              {p.items
                .filter((i) => !i.unassign)
                .map((i) => (
                  <li key={i.label}>
                    {i.label}: <b>{i.rows}</b>
                  </li>
                ))}
              {p.items.every((i) => i.unassign) ? <li>Không có dữ liệu liên quan.</li> : null}
            </ul>
            {p.items.some((i) => i.unassign) ? (
              <div className="text-sm">
                <b>Chỉ gỡ, không xóa người:</b>
                <ul className="ml-4 list-disc">
                  {p.items
                    .filter((i) => i.unassign)
                    .map((i) => (
                      <li key={i.label}>
                        {i.label}: <b>{i.rows}</b>
                      </li>
                    ))}
                </ul>
              </div>
            ) : null}
            <Field label={`Gõ lại ${kind === 'group' ? 'tên nhóm' : 'mã'} (${p.confirmText}) để xác nhận`}>
              <input className="input mt-1" value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
          </>
        ) : null}
        <FormError text={err} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>
            Đóng
          </button>
          {p?.canDelete ? (
            <button
              type="submit"
              className="btn text-danger"
              disabled={busy || text.trim().toUpperCase() !== p.confirmText.toUpperCase()}
            >
              Xóa cả dữ liệu
            </button>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
