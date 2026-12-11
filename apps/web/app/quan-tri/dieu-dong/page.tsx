'use client';

import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DispatchFinder } from '../../../components/dispatch-finder';
import { DataTable } from '../../../components/data-table';
import { PageHeader, Pill, StateNote } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';

type Page<T> = { items: T[]; total: number };
type Dispatch = {
  id: string;
  employee: { id: string; fullName: string };
  fromSite: { name: string } | null;
  toSite: { name: string };
  workDate: string | null;
  fromAt: string;
  toAt: string;
  reason: string | null;
  status: 'draft' | 'active' | 'cancelled';
  canConfirm: boolean;
};
type Site = { id: string; name: string };
type Shift = { id: string; name: string; startTime: string; endTime: string; isActive: boolean };
type Emp = { id: string; fullName: string; orgUnit?: { name: string } };

const ST = {
  draft: ['Chờ xác nhận', 'p-warn'],
  active: ['Đang hiệu lực', 'p-ok'],
  cancelled: ['Đã hủy', 'p-idle'],
} as const;
const VIEWS = [
  ['', 'Tất cả'],
  ['to_confirm', 'Cần tôi xác nhận'],
  ['incoming', 'Điều đến mục tiêu của tôi'],
  ['outgoing', 'Điều đi từ đơn vị tôi'],
] as const;
const fmt = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
const todayVN = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

export default function DispatchPage() {
  const [view, setView] = useState('');
  const list = useApi<Page<Dispatch>>(`/api/dispatches?pageSize=100${view ? `&view=${view}` : ''}`);
  const sites = useApi<Page<Site>>('/api/sites?pageSize=200&isActive=true');
  const shifts = useApi<Shift[]>('/api/shift-templates');

  const [form, setForm] = useState(false);
  const [byQr, setByQr] = useState(false);
  const [tab, setTab] = useState<'find' | 'single'>('find');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [empId, setEmpId] = useState('');
  const [qr, setQr] = useState('');
  const [toSiteId, setToSiteId] = useState('');
  const [workDate, setWorkDate] = useState(todayVN);
  const [shiftId, setShiftId] = useState('');
  const [reason, setReason] = useState('');
  const [formErr, setFormErr] = useState('');
  const [actionErr, setActionErr] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(t);
  }, [search]);
  const emps = useApi<Page<Emp>>(
    form && !byQr && debounced.trim().length >= 2
      ? `/api/employees?pageSize=20&status=active&q=${encodeURIComponent(debounced.trim())}`
      : null,
  );

  async function create(e: FormEvent) {
    e.preventDefault();
    const err = await sendJson('POST', '/api/dispatches', {
      ...(byQr ? { qrToken: qr.trim() } : { employeeId: empId }),
      toSiteId,
      workDate,
      shiftTemplateId: shiftId,
      reason: reason.trim(),
    });
    if (err) return setFormErr(err);
    setFormErr('');
    setForm(false);
    setReason('');
    setEmpId('');
    setQr('');
    list.reload();
  }

  async function act(id: string, what: 'confirm' | 'cancel') {
    const err = await sendJson('POST', `/api/dispatches/${id}/${what}`);
    setActionErr(err ?? '');
    list.reload();
  }

  return (
    <>
      <PageHeader
        title="Điều động"
        sub="Người trong phạm vi của bạn có hiệu lực ngay; người của đơn vị khác chờ bên quản lý xác nhận. Lịch ca chuyển sang mục tiêu nhận ngay để chấm tại chỗ."
        actions={
          <>
            <select
              className="input w-auto"
              value={view}
              onChange={(e) => setView(e.target.value)}
              aria-label="Xem theo"
            >
              {VIEWS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <button className="btn btn-accent" onClick={() => setForm((f) => !f)}>
              <Plus size={15} /> Lệnh điều động
            </button>
          </>
        }
      />
      {form ? (
        <div className="mb-3 flex gap-1.5">
          {(['find', 'single'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-md border px-3 py-1.5 text-[12.5px] ${tab === t ? 'border-ink bg-ink text-brand-500' : 'border-[var(--c-line)] bg-surface/60'}`}
            >
              {t === 'find' ? 'Tìm người theo khu vực' : 'Một người (theo tên / mã QR thẻ)'}
            </button>
          ))}
        </div>
      ) : null}
      {form && tab === 'find' ? <DispatchFinder onDone={list.reload} /> : null}
      {form && tab === 'single' ? (
        <form onSubmit={create} className="glass mb-4 grid gap-2 p-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="text-[13px] sm:col-span-2 lg:col-span-3">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="accent-brand-600"
                checked={byQr}
                onChange={(e) => setByQr(e.target.checked)}
              />{' '}
              Người của đơn vị khác: nhập mã QR trên thẻ
            </label>
          </div>
          {byQr ? (
            <label className="text-[13px] sm:col-span-2">
              Mã QR thẻ
              <input
                className="input mt-1 font-mono"
                value={qr}
                onChange={(e) => setQr(e.target.value)}
                required
                minLength={8}
                maxLength={64}
              />
            </label>
          ) : (
            <div className="text-[13px] sm:col-span-2">
              <label>
                Tìm nhân sự (gõ ít nhất 2 chữ)
                <input className="input mt-1" value={search} onChange={(e) => setSearch(e.target.value)} />
              </label>
              <select
                className="input mt-1"
                value={empId}
                onChange={(e) => setEmpId(e.target.value)}
                required
                aria-label="Nhân sự"
              >
                <option value="">{emps.loading ? 'Đang tìm…' : 'Chọn nhân sự…'}</option>
                {(emps.data?.items ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>
          )}
          <label className="text-[13px]">
            Mục tiêu nhận
            <select
              className="input mt-1"
              value={toSiteId}
              onChange={(e) => setToSiteId(e.target.value)}
              required
            >
              <option value="">Chọn…</option>
              {(sites.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[13px]">
            Ngày công
            <input
              type="date"
              className="input mt-1"
              value={workDate}
              onChange={(e) => setWorkDate(e.target.value)}
              required
            />
          </label>
          <label className="text-[13px]">
            Ca
            <select
              className="input mt-1"
              value={shiftId}
              onChange={(e) => setShiftId(e.target.value)}
              required
            >
              <option value="">Chọn…</option>
              {(shifts.data ?? [])
                .filter((s) => s.isActive)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.startTime}–{s.endTime})
                  </option>
                ))}
            </select>
          </label>
          <label className="text-[13px] sm:col-span-2 lg:col-span-3">
            Lý do
            <input
              className="input mt-1"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              maxLength={255}
            />
          </label>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-3">
            <button type="submit" className="btn btn-accent">
              Tạo lệnh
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
        <DataTable
          rows={list.data?.items ?? []}
          rowKey={(d) => d.id}
          empty="Chưa có lệnh điều động nào."
          columns={[
            {
              key: 'employee',
              header: 'Nhân sự',
              cell: (d) => d.employee.fullName,
              sort: (d) => d.employee.fullName,
              className: 'font-semibold whitespace-nowrap',
            },
            { key: 'from', header: 'Từ mục tiêu', cell: (d) => d.fromSite?.name ?? '–' },
            { key: 'to', header: 'Đến mục tiêu', cell: (d) => d.toSite.name, sort: (d) => d.toSite.name },
            {
              key: 'time',
              header: 'Hiệu lực',
              cell: (d) => `${fmt(d.fromAt)} → ${fmt(d.toAt)}`,
              sort: (d) => d.fromAt,
              className: 'font-mono text-xs whitespace-nowrap',
            },
            {
              key: 'reason',
              header: 'Lý do',
              cell: (d) => d.reason ?? '',
              className: 'min-w-[180px] text-soft',
            },
            {
              key: 'status',
              header: 'Trạng thái',
              cell: (d) => <Pill cls={ST[d.status][1]}>{ST[d.status][0]}</Pill>,
              sort: (d) => d.status,
            },
            {
              key: 'act',
              header: '',
              cell: (d) => (
                <span className="flex gap-1.5">
                  {d.canConfirm ? (
                    <button className="btn btn-accent !px-2 !py-1" onClick={() => void act(d.id, 'confirm')}>
                      Xác nhận
                    </button>
                  ) : null}
                  {d.status !== 'cancelled' ? (
                    <button className="btn !px-2 !py-1" onClick={() => void act(d.id, 'cancel')}>
                      {d.canConfirm ? 'Từ chối' : 'Hủy'}
                    </button>
                  ) : null}
                </span>
              ),
            },
          ]}
        />
      </StateNote>
    </>
  );
}
