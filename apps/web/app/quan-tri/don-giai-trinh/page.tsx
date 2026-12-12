'use client';

import { useSearchParams } from 'next/navigation';
import { useBadgeTab, withCount } from '../../../components/badges';
import { useWorkUnit } from '../../../components/work-unit';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { DetailDrawer } from '../../../components/detail-drawer';
import { DataTable } from '../../../components/data-table';
import { PageHeader, Pill, StateNote, useActionError } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';
import { vnLocalToIso } from '../../../lib/vn-time';

type Page<T> = { items: T[]; total: number };
type Req = {
  id: string;
  code: string;
  employee: { id: string; fullName: string };
  workDate: string;
  toDate: string | null;
  type: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  swap?: {
    entry: { workDate: string; shift: { name: string }; site: { name: string } } | null;
    toEmployee: { fullName: string } | null;
    back: { workDate: string; shift: { name: string }; site: { name: string } } | null;
  };
  outcome: {
    entries: {
      rosterEntryId: string;
      siteName: string;
      siteId: string;
      workDate: string;
      shiftName: string;
      shiftTemplateId: string;
      result: 'applied' | 'locked' | 'has_punches' | 'already';
      alertId?: string;
    }[];
  } | null;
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
  leave: 'Xin nghỉ phép',
};
const ALL_TYPES: Record<string, string> = { ...TYPE, swap: 'Đổi ca' };
const SCHEDULE = new Set(['leave', 'swap']);
const RESULT: Record<string, string> = {
  applied: 'đã cập nhật lịch',
  locked: 'bỏ qua, ca đã khóa',
  has_punches: 'bỏ qua, đã có lượt chấm',
  already: 'đã là nghỉ phép',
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
const fmtRange = (r: { workDate: string; toDate: string | null }) =>
  r.toDate && r.toDate !== r.workDate ? `${fmtDate(r.workDate)}–${fmtDate(r.toDate)}` : fmtDate(r.workDate);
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
  const sp = useSearchParams();
  const qView = sp.get('view');
  const qStatus = sp.get('status');
  // ?type=leave|swap (mục menu "Đăng ký nghỉ phép", "Đăng ký đổi ca") lọc theo loại đơn.
  const qType = sp.get('type');
  const [view, setView] = useState(qView ?? (qType ? 'all' : 'to_approve'));
  const [status, setStatus] = useState(qStatus ?? '');
  const [typeF, setTypeF] = useState(qType ?? '');
  useEffect(() => {
    if (qView) setView(qView);
    if (qStatus) setStatus(qStatus);
    setTypeF(qType ?? '');
    if (qType && !qView) setView('all');
  }, [qView, qStatus, qType]);
  const nPending = useBadgeTab('pending');
  const { scoped } = useWorkUnit();
  const list = useApi<Page<Req>>(
    scoped(`/api/requests?pageSize=100&view=${view}${status ? `&status=${status}` : ''}`),
  );
  const [sel, setSel] = useState<string | null>(null);
  const detail = useApi<Detail>(sel ? `/api/requests/${sel}` : null);
  const [note, setNote] = useState('');
  const [actionErr, setActionErr] = useActionError();

  const [form, setForm] = useState(false);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [f, setF] = useState({
    employeeId: '',
    workDate: todayVN(),
    toDate: todayVN(),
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
    if (f.type !== 'wrong_person' && f.type !== 'leave') {
      if (f.inAt) proposed.inAt = vnIso(f.inAt);
      if (f.outAt) proposed.outAt = vnIso(f.outAt);
    }
    if (f.type === 'wrong_person') proposed.voidEventId = f.voidEventId.trim();
    if (f.type === 'dispatch')
      Object.assign(proposed, { siteId: f.siteId, shiftTemplateId: f.shiftTemplateId });
    const err = await sendJson('POST', '/api/requests', {
      employeeId: f.employeeId,
      workDate: f.workDate,
      ...(f.type === 'leave' ? { toDate: f.toDate } : {}),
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
        title="Đơn giải trình, nghỉ phép, đổi ca"
        sub="Công đã khóa chỉ sửa qua đơn được duyệt đủ cấp. Đơn nghỉ phép/đổi ca duyệt xong thì lịch ca tự cập nhật."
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
                  {k === 'pending' ? withCount(v[0], nPending) : v[0]}
                </option>
              ))}
            </Select>
            <Select
              className="input w-auto"
              value={typeF}
              onChange={(e) => setTypeF(e.target.value)}
              aria-label="Loại đơn"
            >
              <option value="">Mọi loại đơn</option>
              {Object.entries(ALL_TYPES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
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
        <form onSubmit={create} className="glass mb-4 grid gap-3 p-4 lg:p-5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="text-[14px] sm:col-span-2">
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
          <label className="text-[14px]">
            {f.type === 'leave' ? 'Nghỉ từ ngày' : 'Ngày công'}
            <input
              type="date"
              className="input mt-1"
              value={f.workDate}
              onChange={set('workDate')}
              required
            />
          </label>
          {f.type === 'leave' ? (
            <label className="text-[14px]">
              Đến ngày
              <input
                type="date"
                className="input mt-1"
                value={f.toDate}
                min={f.workDate}
                onChange={set('toDate')}
                required
              />
            </label>
          ) : null}
          <label className="text-[14px]">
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
            <label className="text-[14px] sm:col-span-2">
              Mã lượt chấm cần hủy
              <input
                className="input mt-1"
                value={f.voidEventId}
                onChange={set('voidEventId')}
                required
                minLength={36}
                maxLength={36}
              />
            </label>
          ) : f.type === 'leave' ? null : (
            <>
              {f.type !== 'forgot_out' ? (
                <label className="text-[14px]">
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
                <label className="text-[14px]">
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
              <label className="text-[14px]">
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
              <label className="text-[14px]">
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
          <label className="text-[14px] sm:col-span-2 lg:col-span-3">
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
            <p role="alert" className="text-[14px] text-red-700 sm:col-span-2 lg:col-span-3">
              {formErr}
            </p>
          ) : null}
        </form>
      ) : null}

      <StateNote loading={list.loading && !list.data} error={list.error || actionErr}>
        <div>
          <DataTable
            rows={(list.data?.items ?? []).filter((r) => !typeF || r.type === typeF)}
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
                className: ' text-xs',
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
                header: 'Ngày',
                cell: (r) => fmtRange(r),
                sort: (r) => r.workDate,
                className: ' text-xs whitespace-nowrap',
              },
              { key: 'type', header: 'Loại', cell: (r) => ALL_TYPES[r.type] ?? r.type, sort: (r) => r.type },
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
          {sel ? (
            <DetailDrawer title="Chi tiết đơn" width={560} onClose={() => setSel(null)}>
              <div>
                {!sel ? <p className="text-[14px] text-muted">Chọn một đơn để xem chi tiết.</p> : null}
                {sel && detail.loading && !d ? <p className="hud">Đang tải…</p> : null}
                {sel && detail.error ? (
                  <p role="alert" className="text-[14px] text-red-700">
                    {detail.error}
                  </p>
                ) : null}
                {d ? (
                  <>
                    <div className="hud">
                      {d.code} · {ALL_TYPES[d.type] ?? d.type}
                    </div>
                    <div className="mt-1.5 text-base font-bold">{d.employee.fullName}</div>
                    <div className="text-xs text-muted">
                      {d.type === 'leave' ? 'Nghỉ' : 'Ngày công'} {fmtRange(d)} · lập {fmtAt(d.createdAt)}
                    </div>
                    <div className="my-3 flex">
                      {d.steps.map((r, i) => (
                        <div key={i} className="flex-1 text-center text-xs text-muted">
                          <i
                            className={`mx-auto mb-1 block size-3 rounded-full ${d.status === 'approved' || i < d.currentStep ? 'bg-green-600' : i === d.currentStep && d.status === 'pending' ? 'bg-brand-500 ring-4 ring-brand-500/30' : 'bg-track'}`}
                          />
                          {ROLE[r] ?? r}
                        </div>
                      ))}
                    </div>
                    <p className="text-[14px]">
                      <b>Lý do:</b> {d.reason}
                    </p>
                    {d.swap ? (
                      <p className="mt-1 text-[14px]">
                        Ca {d.swap.entry?.shift.name} ngày{' '}
                        {d.swap.entry ? fmtDate(d.swap.entry.workDate) : ''} tại {d.swap.entry?.site.name}:{' '}
                        <b>{d.swap.toEmployee?.fullName}</b> trực thay.
                        {d.swap.back
                          ? ` Đổi lại: ${d.employee.fullName} trực ca ${d.swap.back.shift.name} ngày ${fmtDate(d.swap.back.workDate)} (${d.swap.back.site.name}).`
                          : ''}
                      </p>
                    ) : null}
                    {d.outcome?.entries.length ? (
                      <div className="mt-2 rounded-md border border-[var(--c-line)] p-2 text-xs">
                        <b>Lịch đã cập nhật</b>
                        {d.outcome.entries.map((e) => (
                          <p key={e.rosterEntryId}>
                            {fmtDate(e.workDate)} · {e.shiftName} · {e.siteName}:{' '}
                            {RESULT[e.result] ?? e.result}
                            {e.alertId ? (
                              <>
                                {' · '}
                                <a
                                  className="font-semibold underline"
                                  href={`/quan-tri/dieu-dong?new=1&site=${e.siteId}&date=${e.workDate}&shift=${e.shiftTemplateId}&reason=${encodeURIComponent('Bù người nghỉ phép')}`}
                                >
                                  Điều động bù
                                </a>
                              </>
                            ) : null}
                          </p>
                        ))}
                      </div>
                    ) : d.type === 'leave' && d.status === 'approved' ? (
                      <p className="mt-1 text-xs text-muted">Không có ca nào trong khoảng nghỉ lúc duyệt.</p>
                    ) : null}
                    <p className="mt-1 text-xs text-muted">
                      {d.proposed.inAt ? `Vào ${fmtAt(d.proposed.inAt)} ` : ''}
                      {d.proposed.outAt ? `Ra ${fmtAt(d.proposed.outAt)}` : ''}
                    </p>
                    <div className="mt-3 border-l-2 border-[var(--c-line)] pl-3 text-xs">
                      {d.actions.map((a, i) => (
                        <p key={i} className="mb-2">
                          <b className="text-xs text-brand-700">{fmtAt(a.at)}</b> Bước {a.step + 1}:{' '}
                          {a.action === 'approve' ? 'duyệt' : a.action === 'reject' ? 'từ chối' : a.action}
                          {a.note ? ` (${a.note})` : ''}
                        </p>
                      ))}
                      {d.adjustments.map((a) => (
                        <p key={a.id} className="mb-2">
                          <b className="text-xs text-brand-700">{fmtAt(a.at)}</b> Công đã điều chỉnh ({a.kind}
                          )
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
                                Duyệt
                                {d.currentStep + 1 >= d.steps.length
                                  ? SCHEDULE.has(d.type)
                                    ? ' & cập nhật lịch'
                                    : ' & cập nhật công'
                                  : ''}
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
            </DetailDrawer>
          ) : null}
        </div>
      </StateNote>
    </>
  );
}
