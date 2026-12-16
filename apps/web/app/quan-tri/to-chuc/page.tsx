'use client';

import { Building, ChevronDown, ChevronRight, Pencil, Plus } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { Field, FormActions, FormError, Modal } from '../../../components/form';
import { PageHeader, Pill, StateNote, useActionError } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';

type Unit = {
  id: string;
  parentId: string | null;
  kind: 'company' | 'region' | 'branch';
  code: string;
  shortCode: string | null;
  name: string;
  isActive: boolean;
  inScope: boolean;
};
type TreeNode = Unit & { children: TreeNode[] };

const KIND_LABEL = { company: 'Công ty', region: 'Miền', branch: 'Chi nhánh' } as const;

function build(units: Unit[]): TreeNode[] {
  const map = new Map(units.map((u) => [u.id, { ...u, children: [] as TreeNode[] }]));
  const roots: TreeNode[] = [];
  for (const n of map.values()) {
    const parent = n.parentId ? map.get(n.parentId) : undefined;
    (parent ? parent.children : roots).push(n);
  }
  return roots;
}

function Node({
  node,
  depth,
  onAdd,
  onToggle,
  onEdit,
  canWrite,
}: {
  node: TreeNode;
  depth: number;
  onAdd: (parent: TreeNode) => void;
  onToggle: (n: TreeNode) => void;
  onEdit: (n: TreeNode) => void;
  canWrite: boolean;
}) {
  const [open, setOpen] = useState(node.kind !== 'branch');
  const hasChildren = node.children.length > 0;
  const editable = canWrite && node.inScope;
  return (
    <li>
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-2 hover:bg-brand-500/10"
        style={{ paddingLeft: 8 + depth * 22 }}
      >
        <button
          aria-label={open ? 'Thu gọn' : 'Mở rộng'}
          disabled={!hasChildren}
          onClick={() => setOpen((o) => !o)}
          className="grid size-5 place-items-center disabled:opacity-0"
        >
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        <Building size={15} className="text-brand-600" />
        <span
          className={`${node.kind === 'branch' ? 'font-medium' : 'font-bold'} ${node.isActive ? '' : 'text-faint line-through'}`}
        >
          {node.name}
        </span>
        <Pill cls={node.kind === 'branch' ? 'p-idle' : 'p-gold'}>{node.shortCode ? `${node.code} · ${node.shortCode}` : node.code}</Pill>
        <span className="hud hidden sm:inline">{KIND_LABEL[node.kind]}</span>
        {!node.isActive ? <Pill cls="p-warn">Ngừng hoạt động</Pill> : null}
        <span className="ml-auto flex gap-2">
          {editable ? (
            <button className="btn !px-2 !py-1" onClick={() => onEdit(node)} aria-label={`Sửa ${node.name}`}>
              <Pencil size={13} /> Sửa
            </button>
          ) : null}
          {editable && node.kind !== 'branch' ? (
            <button className="btn !px-2 !py-1" onClick={() => onAdd(node)}>
              <Plus size={13} /> {node.kind === 'company' ? 'Miền' : 'Chi nhánh'}
            </button>
          ) : null}
          {editable && node.kind !== 'company' ? (
            <button className="btn !px-2 !py-1" onClick={() => onToggle(node)}>
              {node.isActive ? 'Ngừng' : 'Bật lại'}
            </button>
          ) : null}
        </span>
      </div>
      {hasChildren && open ? (
        <ul>
          {node.children.map((c) => (
            <Node
              key={c.id}
              node={c}
              depth={depth + 1}
              onAdd={onAdd}
              onToggle={onToggle}
              onEdit={onEdit}
              canWrite={canWrite}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export default function OrgPage() {
  const { can } = useAuth();
  const { data, error, loading, reload } = useApi<Unit[]>('/api/org-units');
  const tree = useMemo(() => build(data ?? []), [data]);
  const [parent, setParent] = useState<TreeNode | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [formErr, setFormErr] = useState('');
  const [actionErr, setActionErr] = useActionError();
  const [editing, setEditing] = useState<TreeNode | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!parent) return;
    const err = await sendJson('POST', '/api/org-units', {
      parentId: parent.id,
      kind: parent.kind === 'company' ? 'region' : 'branch',
      code: code.trim(),
      name: name.trim(),
    });
    if (err) return setFormErr(err);
    setParent(null);
    setCode('');
    setName('');
    setFormErr('');
    reload();
  }

  async function toggle(n: TreeNode) {
    const err = await sendJson('PATCH', `/api/org-units/${n.id}`, { isActive: !n.isActive });
    setActionErr(err ?? '');
    if (!err) reload();
  }

  return (
    <>
      <PageHeader
        title="Cây tổ chức"
        sub="Công ty → VP đại diện 3 miền → Chi nhánh. Cán bộ gắn trực tiếp vào chi nhánh (không có cấp Đội)."
      />
      <StateNote loading={loading} error={error || actionErr}>
        {parent ? (
          <form onSubmit={add} className="glass mb-4 grid gap-3 p-4 lg:p-5 sm:grid-cols-[140px_1fr_auto]">
            <label className="text-[14px]">
              Mã
              <input
                className="input mt-1"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                maxLength={32}
              />
            </label>
            <label className="text-[14px]">
              Tên {parent.kind === 'company' ? 'miền' : 'chi nhánh'} (thuộc {parent.name})
              <input
                className="input mt-1"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={191}
              />
            </label>
            <div className="flex items-end gap-2">
              <button type="submit" className="btn btn-accent">
                Thêm
              </button>
              <button type="button" className="btn" onClick={() => setParent(null)}>
                Hủy
              </button>
            </div>
            {formErr ? (
              <p role="alert" className="text-[14px] text-red-700 sm:col-span-3">
                {formErr}
              </p>
            ) : null}
          </form>
        ) : null}
        <div className="glass p-2 sm:p-4 lg:p-5">
          <ul>
            {tree.map((n) => (
              <Node
                key={n.id}
                node={n}
                depth={0}
                onAdd={setParent}
                onToggle={(x) => void toggle(x)}
                onEdit={setEditing}
                canWrite={can('org.write')}
              />
            ))}
          </ul>
          {tree.length === 0 ? (
            <p className="p-6 text-center text-[14px] text-muted">
              Chưa có đơn vị nào trong phạm vi của bạn.
            </p>
          ) : null}
        </div>
      </StateNote>
      {editing ? (
        <EditUnit
          node={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      ) : null}
    </>
  );
}

/** Sửa tên đơn vị (mã giữ nguyên vì đã dùng ở nhiều nơi). */
function EditUnit({ node, onClose, onSaved }: { node: TreeNode; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(node.name);
  const [shortCode, setShortCode] = useState(node.shortCode ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const error = await sendJson('PATCH', `/api/org-units/${node.id}`, {
      name: name.trim(),
      shortCode: shortCode.trim() || null,
    });
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }
  return (
    <Modal title={`Sửa ${KIND_LABEL[node.kind].toLowerCase()}`} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3">
        <Field label="Mã" hint="Không đổi được mã.">
          <input className="input mt-1" value={node.code} disabled />
        </Field>
        <Field label="Tên">
          <input
            className="input mt-1"
            required
            maxLength={191}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Mã ngắn" hint="Đứng đầu mã mục tiêu mới, ví dụ CN08. Chữ không dấu và số, tối đa 8 ký tự.">
          <input
            className="input mt-1"
            maxLength={8}
            value={shortCode}
            onChange={(e) => setShortCode(e.target.value.toUpperCase())}
          />
        </Field>
        <FormError text={err} />
        <FormActions busy={busy} onCancel={onClose} submit="Lưu" />
      </form>
    </Modal>
  );
}
