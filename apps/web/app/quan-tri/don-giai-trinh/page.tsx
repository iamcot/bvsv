'use client';

import { useWorkUnit } from '../../../components/work-unit';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { DataTable } from '../../../components/data-table';
import { PageHeader, Pill, StateNote } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';
import { vnLocalToIso } from '../../../lib/vn-time';

type Page<T> = { items: T[]; total: number };
type Req = {
  id: string;
  code: string;
  employee: { id: string; fullName: string };
  workDate: string;
  type: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  currentStep: number;
  steps: string[];
  awaitingRole: string | null;
  proposed: Record<string, string | undefined>;
  createdAt: string;
};
type Detail = Req & {
  actions: { step: number; action: string; note: string | null; at: string }[];
  adjustments: { id: string; kind: string; at: string }[];
};
type Site = { id: string; name: string };
type Shift = { id: string; name: string; isActive: boolean };
type Emp = { id: string; fullName: string; orgUnit?: { name: string } };

const TYPE: Record<string, string> = {
  forgot_in: 'Quên chấm vào',
  forgot_out: 'Quên chấm ra',
  wrong_person: 'Chấm nhầm người',
  dispatch: 'Điều động đột xuất',
  other: 'Khác',
};
const ST = {
  pending: ['Chờ duyệt', 'p-warn'],
  approved: ['Đã duyệt', 'p-ok'],
  rejected: ['Từ chối', 'p-bad'],
  cancelled: ['Đã hủy', 'p-idle'],
} as const;
const ROLE: Record<string, string> = {
  hr_branch: 'HC chi nhánh',
  hr_head: 'Trưởng phòng HC',
  leadership: 'Ban lãnh đạo',
  admin: 'Quản trị',
};
const fmtDate = (d: string) => d.split('-').reverse().join('/');
const fmtAt = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
const vnIso = (local: string) => vnLocalToIso(local) ?? local;
const todayVN = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

export default function RequestsPage() {
  const { can } = useAuth();
  const [view, setView] = useState('to_approve');
  const [status, setStatus] = useState('');
  const { scoped } = useWorkUnit();
  const list = useApi<Page<Req>>(
    scoped(`/api/requests?pageSize=100&view=${view}${status ? `&status=${status}` : ''}`),
  );
  const [sel, setSel] = useState<string | null>(null);
  const detail = useApi<Detail>(sel ? `/api/requests/${sel}` : null);
  const [note, setNote] = useState('');
  const [actionErr, setActionErr] = useState('');

  const [form, setForm] = useState(false);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [f, setF] = useState({
    employeeId: '',
    workDate: todayVN(),
    type: 'forgot_in',
    inAt: '',
    outAt: '',
    voidEventId: '',
    siteId: '',
    shiftTemplateId: '',
    reason: '',
  });
  const [formErr, setFormErr] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(t);
  }, [search]);
  const emps = useApi<Page<Emp>>(
    form && debounced.trim().length >= 2
      ? `/api/employees?pageSize=20&q=${encodeURIComponent(debounced.trim())}`
      : null,
  );
  const sites = useApi<Page<Site>>(form && f.type === 'dispatch' ? '/api/sites?pageSize=200' : null);
  const shifts = useApi<Shift[]>(form && f.type === 'dispatch' ? '/api/shift-templates' : null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  async function create(e: FormEvent) {
    e.preventDefault();
    const proposed: Record<string, string> = {};
    if (f.type !== 'wrong_person') {
      if (f.inAt) proposed.inAt = vnIso(f.inAt);
      if (f.outAt) proposed.outAt = vnIso(f.outAt);
    }
    if (f.type === 'wrong_person') proposed.voidEventId = f.voidEventId.trim();
    if (f.type === 'dispatch')
      Object.assign(proposed, { siteId: f.siteId, shiftTemplateId: f.shiftTemplateId });
    const err = await sendJson('POST', '/api/requests', {
      employeeId: f.employeeId,
      workDate: f.workDate,
      type: f.type,
      proposed,
      reason: f.reason.trim(),
    });
    if (err) return setFormErr(err);
    setFormErr('');
    setForm(false);
    setF((x) => ({ ...x, reason: '', inAt: '', outAt: '', voidEventId: '' }));
    list.reload();
  }

  async function act(what: 'approve' | 'reject' | 'cancel') {
    if (!sel) return;
    const err = await sendJson(
      'POST',
      `/api/requests/${sel}/${what}`,
      what === 'cancel' ? undefined : { note: note.trim() || undefined },
    );
    setActionErr(err ?? '');
    if (!err) {
      setNote('');
      list.reload();
      detail.reload();
    }
  }

  const d = detail.data;
  return (
    <>
      <PageHeader
        scoped
        title="Đơn giải trình"
        sub="Công đã khóa chỉ sửa qua đơn được duyệt đủ cấp. Hạn lập đơn tính từ ngày công."
        actions={
          <>
            <Select
              className="input w-auto"
              value={view}
              onChange={(e) => setView(e.target.value)}
              aria-label="Xem theo"
            >
              {can('requests.approve') ? <option value="to_approve">Chờ tôi duyệt</option> : null}
              <option value="mine">Tôi lập</option>
              <option value="all">Tất cả</option>
            </Select>
            <Select
              className="input w-auto"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              aria-label="Trạng thái"
            >
              <option value="">Mọi trạng thái</option>
              {Object.entries(ST).map(([k, v]) => (
                <option key={k} value={k}>
                  {v[0]}
                </option>
              ))}
            </Select>
            {can('requests.write') ? (
              <button className="btn btn-accent" onClick={() => setForm((x) => !x)}>
                <Plus size={15} /> Lập đơn
              </button>
            ) : null}
          </>
        }
      />
      {form ? (
        <form onSubmit={create} className="glass mb-4 grid gap-2 p-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="text-[13px] sm:col-span-2">
            <label>
              Tìm nhân sự (từ 2 chữ)
              <input className="input mt-1" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <Select
              className="input mt-1"
              value={f.employeeId}
              onChange={set('employeeId')}
              required
              aria-label="Nhân sự"
            >
              <option value="">{emps.loading ? 'Đang tìm…' : 'Chọn nhân sự…'}</option>
              {(emps.data?.items ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </Select>
          </div>
          <label className="text-[13px]">
            Ngày công
            <input
              type="date"
              className="input mt-1"
              value={f.workDate}
              onChange={set('workDate')}
              required
            />
          </label>
          <label className="text-[13px]">
            Loại đơn
            <Select className="input mt-1" value={f.type} onChange={set('type')}>
              {Object.entries(TYPE).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </label>
          {f.type === 'wrong_person' ? (
            <label className="text-[13px] sm:col-span-2">
              Mã lượt chấm cần hủy
              <input
                className="input mt-1 font-mono"
                value={f.voidEventId}
                onChange={set('voidEventId')}
                required
                minLength={36}
                maxLength={36}
              />
            </label>
          ) : (
            <>
              {f.type !== 'forgot_out' ? (
                <label className="text-[13px]">
                  Giờ vào đề xuất (giờ VN)
                  <input
                    type="datetime-local"
                    className="input mt-1"
                    value={f.inAt}
                    onChange={set('inAt')}
                    required={f.type === 'forgot_in'}
                  />
                </label>
              ) : null}
              {f.type !== 'forgot_in' ? (
                <label className="text-[13px]">
                  Giờ ra đề xuất (giờ VN)
                  <input
                    type="datetime-local"
                    className="input mt-1"
                    value={f.outAt}
                    onChange={set('outAt')}
                    required={f.type === 'forgot_out'}
                  />
                </label>
              ) : null}
            </>
          )}
          {f.type === 'dispatch' ? (
            <>
              <label className="text-[13px]">
                Mục tiêu
                <Select className="input mt-1" value={f.siteId} onChange={set('siteId')} required>
                  <option value="">Chọn…</option>
                  {(sites.data?.items ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="text-[13px]">
                Ca
                <Select
                  className="input mt-1"
                  value={f.shiftTemplateId}
                  onChange={set('shiftTemplateId')}
                  required
                >
                  <option value="">Chọn…</option>
                  {(shifts.data ?? [])
                    .filter((s) => s.isActive)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </Select>
              </label>
            </>
          ) : null}
          <label className="text-[13px] sm:col-span-2 lg:col-span-3">
            Lý do
            <input
              className="input mt-1"
              value={f.reason}
              onChange={set('reason')}
              required
              maxLength={1000}
            />
          </label>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-3">
            <button type="submit" className="btn btn-accent">
              Gửi đơn
            </button>
            <button type="button" className="btn" onClick={() => setForm(false)}>
              Hủy
            </button>
          </div>
          {formErr ? (
            <p role="alert" className="text-[13px] text-red-700 sm:col-span-2 lg:col-span-3">
              {formErr}
            </p>
          ) : null}
        </form>
      ) : null}

      <StateNote loading={list.loading && !list.data} error={list.error || actionErr}>
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <DataTable
            rows={list.data?.items ?? []}
            rowKey={(r) => r.id}
            onRowClick={(r) => setSel(r.id)}
            activeKey={sel ?? undefined}
            empty="Không có đơn nào."
            columns={[
              {
                key: 'code',
                header: 'Mã',
                cell: (r) => r.code,
                sort: (r) => r.code,
                className: 'font-mono text-xs',
              },
              {
                key: 'employee',
                header: 'Nhân viên',
                cell: (r) => r.employee.fullName,
                sort: (r) => r.employee.fullName,
                className: 'font-semibold whitespace-nowrap',
              },
              {
                key: 'day',
                header: 'Ngày công',
                cell: (r) => fmtDate(r.workDate),
                sort: (r) => r.workDate,
                className: 'font-mono text-xs whitespace-nowrap',
              },
              { key: 'type', header: 'Loại', cell: (r) => TYPE[r.type] ?? r.type, sort: (r) => r.type },
              {
                key: 'status',
                header: 'Trạng thái',
                sort: (r) => r.status,
                cell: (r) => (
                  <Pill cls={ST[r.status][1]}>
                    {ST[r.status][0]}
                    {r.status === 'pending' ? ` ${r.currentStep + 1}/${r.steps.length}` : ''}
                  </Pill>
                ),
              },
            ]}
          />
          <div className="glass p-4">
            {!sel ? <p className="text-[13px] text-muted">Chọn một đơn để xem chi tiết.</p> : null}
            {sel && detail.loading && !d ? <p className="hud">Đang tải…</p> : null}
            {sel && detail.error ? (
              <p role="alert" className="text-[13px] text-red-700">
                {detail.error}
              </p>
            ) : null}
            {d ? (
              <>
                <div className="hud">
                  {d.code} · {TYPE[d.type] ?? d.type}
                </div>
                <div className="mt-1.5 text-base font-bold">{d.employee.fullName}</div>
                <div className="font-mono text-xs text-muted">
                  Ngày công {fmtDate(d.workDate)} · lập {fmtAt(d.createdAt)}
                </div>
                <div className="my-3 flex">
                  {d.steps.map((r, i) => (
                    <div key={i} className="flex-1 text-center text-[11.5px] text-muted">
                      <i
                        className={`mx-auto mb-1 block size-3 rounded-full ${d.status === 'approved' || i < d.currentStep ? 'bg-green-600' : i === d.currentStep && d.status === 'pending' ? 'bg-brand-500 ring-4 ring-brand-500/30' : 'bg-track'}`}
                      />
                      {ROLE[r] ?? r}
                    </div>
                  ))}
                </div>
                <p className="text-[13px]">
                  <b>Lý do:</b> {d.reason}
                </p>
                <p className="mt-1 font-mono text-xs text-muted">
                  {d.proposed.inAt ? `Vào ${fmtAt(d.proposed.inAt)} ` : ''}
                  {d.proposed.outAt ? `Ra ${fmtAt(d.proposed.outAt)}` : ''}
                </p>
                <div className="mt-3 border-l-2 border-[var(--c-line)] pl-3 text-xs">
                  {d.actions.map((a, i) => (
                    <p key={i} className="mb-2">
                      <b className="font-mono text-[11px] text-brand-700">{fmtAt(a.at)}</b> Bước {a.step + 1}:{' '}
                      {a.action === 'approve' ? 'duyệt' : a.action === 'reject' ? 'từ chối' : a.action}
                      {a.note ? ` (${a.note})` : ''}
                    </p>
                  ))}
                  {d.adjustments.map((a) => (
                    <p key={a.id} className="mb-2">
                      <b className="font-mono text-[11px] text-brand-700">{fmtAt(a.at)}</b> Công đã điều chỉnh
                      ({a.kind})
                    </p>
                  ))}
                </div>
                {d.status === 'pending' ? (
                  <div className="mt-3 space-y-2">
                    <input
                      className="input"
                      placeholder="Ghi chú (bắt buộc khi từ chối)"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={500}
                    />
                    <div className="flex gap-2">
                      {can('requests.approve') ? (
                        <>
                          <button
                            className="btn flex-1"
                            disabled={!note.trim()}
                            onClick={() => void act('reject')}
                          >
                            Từ chối
                          </button>
                          <button className="btn btn-accent flex-[2]" onClick={() => void act('approve')}>
                            Duyệt{d.currentStep + 1 >= d.steps.length ? ' & cập nhật công' : ''}
                          </button>
                        </>
                      ) : null}
                      {can('requests.write') ? (
                        <button className="btn" onClick={() => void act('cancel')}>
                          Hủy đơn
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      </StateNote>
    </>
  );
}
