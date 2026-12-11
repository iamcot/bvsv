'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../../lib/auth';
import { readError, sendJson, useApi } from '../../lib/use-api';
import { BranchSelect, Field, FormActions, FormError, Modal } from '../form';

type Kind = 'official' | 'probation' | 'seasonal';
type Status = 'active' | 'suspended' | 'resigned' | 'abandoned';
const KIND: Record<Kind, string> = { official: 'Chính thức', probation: 'Thử việc', seasonal: 'Thời vụ' };
const STATUS: Record<Status, string> = {
  active: 'Đang làm',
  suspended: 'Tạm ngưng',
  resigned: 'Đã nghỉ',
  abandoned: 'Nghỉ ngang',
};
const today = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86400_000).toISOString().slice(0, 10);

/** Thêm nhân sự mới. CCCD là mã nhân viên và không sửa được sau khi tạo. */
export function EmployeeCreateForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    fullName: '',
    cccd: '',
    dob: '',
    gender: '',
    phone: '',
    hometown: '',
    orgUnitId: '',
    title: '',
    kind: 'official' as Kind,
    startDate: today(),
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const opt = (v: string) => (v.trim() ? v.trim() : undefined);
    const error = await sendJson('POST', '/api/employees', {
      fullName: f.fullName.trim(),
      cccd: f.cccd.trim(),
      dob: opt(f.dob),
      gender: opt(f.gender),
      phone: opt(f.phone),
      hometown: opt(f.hometown),
      orgUnitId: f.orgUnitId,
      title: opt(f.title),
      kind: f.kind,
      startDate: f.startDate,
    });
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }

  return (
    <Modal title="Thêm nhân sự" onClose={onClose} wide>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Họ tên">
          <input className="input" value={f.fullName} onChange={set('fullName')} maxLength={191} required />
        </Field>
        <Field label="Số CCCD (mã nhân viên)" hint="9 hoặc 12 chữ số">
          <input
            className="input font-mono"
            inputMode="numeric"
            value={f.cccd}
            onChange={set('cccd')}
            pattern="\d{9}|\d{12}"
            required
          />
        </Field>
        <Field label="Ngày sinh">
          <input className="input" type="date" value={f.dob} onChange={set('dob')} />
        </Field>
        <Field label="Giới tính">
          <select className="input" value={f.gender} onChange={set('gender')}>
            <option value="">—</option>
            <option value="Nam">Nam</option>
            <option value="Nữ">Nữ</option>
          </select>
        </Field>
        <Field label="Số điện thoại">
          <input className="input" inputMode="tel" value={f.phone} onChange={set('phone')} maxLength={20} />
        </Field>
        <Field label="Quê quán">
          <input className="input" value={f.hometown} onChange={set('hometown')} maxLength={255} />
        </Field>
        <Field label="Chi nhánh">
          <BranchSelect
            value={f.orgUnitId}
            onChange={(v) => setF((x) => ({ ...x, orgUnitId: v }))}
            required
          />
        </Field>
        <Field label="Chức danh">
          <input className="input" value={f.title} onChange={set('title')} maxLength={100} />
        </Field>
        <Field label="Loại hợp đồng">
          <select className="input" value={f.kind} onChange={set('kind')}>
            {Object.entries(KIND).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Ngày bắt đầu làm việc">
          <input className="input" type="date" value={f.startDate} onChange={set('startDate')} required />
        </Field>
        <FormError text={err} />
        <FormActions busy={busy} onCancel={onClose} submit="Tạo nhân sự" />
      </form>
    </Modal>
  );
}

type Detail = {
  id: string;
  fullName: string;
  title: string | null;
  kind: Kind;
  status: Status;
  orgUnit: { id: string; name: string };
  assignments: {
    id: string;
    site: { id: string; code: string; name: string };
    postId: string | null;
    fromDate: string;
    toDate: string | null;
  }[];
};
type SiteOpt = { id: string; code: string; name: string };
type PostOpt = { id: string; name: string };

/** Sửa thông tin, điều chuyển đơn vị và quản lý biên chế tại mục tiêu của một nhân sự. */
export function EmployeeEditForm({
  employeeId,
  onClose,
  onSaved,
  onRefresh,
}: {
  employeeId: string;
  onClose: () => void;
  onSaved: () => void;
  onRefresh: () => void;
}) {
  const [d, setD] = useState<Detail | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [f, setF] = useState({
    title: '',
    kind: 'official' as Kind,
    status: 'active' as Status,
    orgUnitId: '',
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const res = await apiFetch(`/api/employees/${employeeId}`);
      if (!res.ok) return setLoadErr(await readError(res));
      const e = (await res.json()) as Detail;
      setD(e);
      setF({ title: e.title ?? '', kind: e.kind, status: e.status, orgUnitId: e.orgUnit.id });
    } catch {
      setLoadErr('Không kết nối được máy chủ.');
    }
  }
  useEffect(() => {
    void load();
  }, [employeeId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!d) return;
    const leaving = f.status === 'resigned' || f.status === 'abandoned';
    if (
      leaving &&
      d.status !== f.status &&
      !window.confirm('Nghỉ việc sẽ kết thúc biên chế và vô hiệu thẻ QR. Tiếp tục?')
    )
      return;
    setBusy(true);
    const error = await sendJson('PATCH', `/api/employees/${employeeId}`, {
      title: f.title.trim() || null,
      kind: f.kind,
      status: f.status,
      orgUnitId: f.orgUnitId,
    });
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }

  return (
    <Modal title={d ? `Sửa nhân sự · ${d.fullName}` : 'Sửa nhân sự'} onClose={onClose} wide>
      {loadErr ? <FormError text={loadErr} /> : null}
      {!d && !loadErr ? <p className="hud">Đang tải…</p> : null}
      {d ? (
        <>
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
            <Field label="Chức danh">
              <input
                className="input"
                value={f.title}
                maxLength={100}
                onChange={(e) => setF((x) => ({ ...x, title: e.target.value }))}
              />
            </Field>
            <Field label="Loại hợp đồng">
              <select
                className="input"
                value={f.kind}
                onChange={(e) => setF((x) => ({ ...x, kind: e.target.value as Kind }))}
              >
                {Object.entries(KIND).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Chi nhánh (đổi để điều chuyển đơn vị)">
              <BranchSelect
                value={f.orgUnitId}
                onChange={(v) => setF((x) => ({ ...x, orgUnitId: v }))}
                required
              />
            </Field>
            <Field label="Trạng thái">
              <select
                className="input"
                value={f.status}
                onChange={(e) => setF((x) => ({ ...x, status: e.target.value as Status }))}
              >
                {Object.entries(STATUS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <FormError text={err} />
            <FormActions busy={busy} onCancel={onClose} />
          </form>
          <AssignmentsSection
            detail={d}
            onChanged={() => {
              void load();
              onRefresh();
            }}
          />
        </>
      ) : null}
    </Modal>
  );
}

function AssignmentsSection({ detail, onChanged }: { detail: Detail; onChanged: () => void }) {
  const sites = useApi<{ items: SiteOpt[] }>('/api/sites?pageSize=200&isActive=true');
  const [siteId, setSiteId] = useState('');
  const posts = useApi<PostOpt[]>(siteId ? `/api/sites/${siteId}/posts` : null);
  const [postId, setPostId] = useState('');
  const [from, setFrom] = useState(today());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const open = detail.assignments.find((a) => !a.toDate || a.toDate >= today());
  const canAssign = detail.status === 'active';

  async function assign(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    // Điều chuyển: kết thúc biên chế đang mở vào ngày trước ngày bắt đầu mới.
    if (open && (!open.toDate || open.toDate >= from)) {
      const endDay = addDays(from, -1);
      if (endDay < open.fromDate) {
        setBusy(false);
        return setErr('Ngày bắt đầu mới phải sau ngày bắt đầu của biên chế hiện tại.');
      }
      const e1 = await sendJson('PATCH', `/api/assignments/${open.id}`, { toDate: endDay });
      if (e1) {
        setBusy(false);
        return setErr(e1);
      }
    }
    const e2 = await sendJson('POST', `/api/employees/${detail.id}/assignments`, {
      siteId,
      postId: postId || undefined,
      fromDate: from,
    });
    setBusy(false);
    if (e2) return setErr(e2);
    setSiteId('');
    setPostId('');
    onChanged();
  }

  async function end(id: string) {
    const e1 = await sendJson('PATCH', `/api/assignments/${id}`, { toDate: today() });
    if (e1) return setErr(e1);
    onChanged();
  }

  return (
    <section className="mt-5 border-t border-[rgb(150_120_40/0.2)] pt-3">
      <h3 className="hud mb-2">Biên chế tại mục tiêu</h3>
      <ul className="mb-3 text-[13px]">
        {detail.assignments.map((a) => {
          const active = !a.toDate || a.toDate >= today();
          return (
            <li
              key={a.id}
              className="flex flex-wrap items-center gap-2 border-t border-[rgb(150_120_40/0.12)] py-2 first:border-0"
            >
              <span className="font-semibold">{a.site.name}</span>
              <span className="font-mono text-xs text-muted">
                {a.fromDate} → {a.toDate ?? 'nay'}
              </span>
              {active ? (
                <button className="btn ml-auto !px-2 !py-1" onClick={() => void end(a.id)}>
                  Kết thúc hôm nay
                </button>
              ) : null}
            </li>
          );
        })}
        {detail.assignments.length === 0 ? <li className="text-muted">Chưa được gán mục tiêu nào.</li> : null}
      </ul>
      {canAssign ? (
        <form onSubmit={assign} className="grid gap-3 sm:grid-cols-3">
          <Field label={open ? 'Chuyển sang mục tiêu' : 'Gán mục tiêu'}>
            <select
              className="input"
              value={siteId}
              onChange={(e) => {
                setSiteId(e.target.value);
                setPostId('');
              }}
              required
            >
              <option value="">— Chọn mục tiêu —</option>
              {(sites.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Vị trí gác (tùy chọn)">
            <select
              className="input"
              value={postId}
              onChange={(e) => setPostId(e.target.value)}
              disabled={!siteId}
            >
              <option value="">— Không chỉ định —</option>
              {(posts.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Từ ngày">
            <input
              className="input"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              required
            />
          </Field>
          <div className="sm:col-span-3">
            <button type="submit" className="btn btn-accent" disabled={busy || !siteId}>
              {open ? 'Điều chuyển' : 'Gán mục tiêu'}
            </button>
            {open ? (
              <span className="ml-2 text-xs text-muted">
                Biên chế hiện tại sẽ kết thúc vào ngày trước ngày bắt đầu mới.
              </span>
            ) : null}
          </div>
          <FormError text={err} />
        </form>
      ) : (
        <p className="text-[13px] text-muted">Chỉ nhân sự đang làm mới được gán mục tiêu.</p>
      )}
    </section>
  );
}
