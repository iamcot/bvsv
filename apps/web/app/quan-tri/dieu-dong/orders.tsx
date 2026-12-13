'use client';

import { SitePicker } from '../../../components/site-picker';
import { useSearchParams } from 'next/navigation';
import { useBadgeTab, withCount } from '../../../components/badges';
import { useWorkUnit } from '../../../components/work-unit';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DispatchDetail } from '../../../components/detail/dispatch-detail';
import { DetailDrawer } from '../../../components/detail-drawer';
import { DispatchFinder } from '../../../components/dispatch-finder';
import { DataTable } from '../../../components/data-table';
import { EmployeePicker, type EmployeeOption } from '../../../components/employee-picker';
import { PageHeader, Pill, StateNote, useActionError } from '../../../components/ui';
import { UnmetBadge, UnmetList } from '../../../components/dispatch-exception';
import { useAuth } from '../../../components/auth-provider';
import { postDispatch, type Unmet } from '../../../lib/dispatch-post';
import { sendJson, useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';
import { useQuery, useReturnTo } from '../../../lib/return-to';
import { Seg } from '../../../components/antd-inputs';

type Page<T> = { items: T[]; total: number };
type Dispatch = {
  id: string;
  employee: { id: string; fullName: string };
  replaces: { id: string; fullName: string } | null;
  fromSite: { name: string } | null;
  toSite: { name: string };
  workDate: string | null;
  fromAt: string;
  toAt: string;
  reason: string | null;
  status: 'draft' | 'active' | 'cancelled';
  canConfirm: boolean;
  standardUnmet?: Unmet[];
  exceptionReason?: string | null;
};
type Shift = { id: string; name: string; startTime: string; endTime: string; isActive: boolean };

/** Lệnh đang hiệu lực nhưng đã quá giờ khóa công của ca thì hiển thị "Đã hết hiệu lực". */
const effective = (d: { status: 'draft' | 'active' | 'cancelled'; toAt: string; fromAt: string }) =>
  d.status === 'active' && Date.parse(d.toAt) < Date.now()
    ? (['Đã hết hiệu lực', 'p-idle'] as const)
    : d.status === 'active' && Date.parse(d.fromAt) > Date.now()
      ? (['Có hiệu lực từ ' + fmtShort(d.fromAt), 'p-ok'] as const)
      : ST[d.status];
const fmtShort = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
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

type Chip = 'open' | 'draft' | 'live' | 'expired' | 'cancelled' | 'all';
const CHIPS: [Chip, string][] = [
  ['open', 'Cần xử lý'],
  ['draft', 'Chờ xác nhận'],
  ['live', 'Đang hiệu lực'],
  ['expired', 'Đã hết hiệu lực'],
  ['cancelled', 'Đã hủy'],
  ['all', 'Tất cả'],
];
const chipOf = (d: Dispatch): Exclude<Chip, 'open' | 'all'> =>
  d.status === 'draft'
    ? 'draft'
    : d.status === 'cancelled'
      ? 'cancelled'
      : Date.parse(d.toAt) < Date.now()
        ? 'expired'
        : 'live';

/** Lệnh điều động và lịch sử trong một danh sách; lọc theo trạng thái, ngày, mục tiêu, nhân sự. */
export function DispatchOrders() {
  // ?view=lich-su (liên kết cũ): xem mọi lệnh, kể cả đã hết hạn hoặc hủy.
  const qView = useSearchParams().get('view');
  const apiView = qView === 'lich-su' ? '' : qView;
  const [view, setView] = useState(apiView ?? '');
  useEffect(() => {
    setView(apiView ?? '');
  }, [apiView]);
  const [chip, setChip] = useState<Chip>(qView === 'lich-su' ? 'all' : 'open');
  const [dFrom, setDFrom] = useState('');
  const [dTo, setDTo] = useState('');
  const [fSite, setFSite] = useState('');
  const [fEmp, setFEmp] = useState('');
  const nToConfirm = useBadgeTab('to_confirm');
  const { scoped } = useWorkUnit();
  const qs =
    `pageSize=100${view ? `&view=${view}` : ''}${fSite ? `&siteId=${fSite}` : ''}` +
    `${dFrom ? `&from=${dFrom}` : ''}${dTo ? `&to=${dTo}` : ''}`;
  const list = useApi<Page<Dispatch>>(scoped(`/api/dispatches?${qs}`));
  const all = list.data?.items ?? [];
  const needle = fEmp.trim().toLowerCase();
  const count = (c: Chip) =>
    all.filter((d) => (c === 'open' ? ['draft', 'live'].includes(chipOf(d)) : c === 'all' || chipOf(d) === c)).length;
  const rows = all.filter(
    (d) =>
      (chip === 'all' || (chip === 'open' ? ['draft', 'live'].includes(chipOf(d)) : chipOf(d) === chip)) &&
      (!needle || d.employee.fullName.toLowerCase().includes(needle)),
  );
  const shifts = useApi<Shift[]>('/api/shift-templates');

  const [form, setFormRaw] = useState(false);
  const setForm = setFormRaw;
  const [byQr, setByQr] = useState(false);
  const [tab, setTab] = useState<'find' | 'single'>('find');
  const [emp, setEmp] = useState<EmployeeOption | null>(null);
  const [replaces, setReplaces] = useState<EmployeeOption | null>(null);
  const [qr, setQr] = useState('');
  const [toSiteId, setToSiteId] = useState('');
  const [workDate, setWorkDate] = useState(todayVN);
  const [shiftId, setShiftId] = useState('');
  const [reason, setReason] = useState('');
  const { can } = useAuth();
  const [formErr, setFormErr] = useState('');
  const [unmet, setUnmet] = useState<Unmet[] | null>(null);
  const [exception, setException] = useState('');
  const canException = can('dispatch.exception');
  const [actionErr, setActionErr] = useActionError();
  const [openId, setOpenId] = useState<string | null>(null);

  // Đến từ trang khác (cảnh báo, bảng trực ca): mở sẵn form, điền sẵn mục tiêu/ngày/ca/lý do.
  const query = useQuery();
  const returnTo = useReturnTo();
  const prefill = query?.get('new')
    ? {
        site: query.get('site') ?? undefined,
        date: query.get('date') ?? undefined,
        shift: query.get('shift') ?? undefined,
        reason: query.get('reason') ?? undefined,
        alert: query.get('alert') ?? undefined,
        need: Number(query.get('need')) || undefined,
      }
    : undefined;
  useEffect(() => {
    if (!prefill) return;
    setForm(true);
    if (prefill.site) setToSiteId(prefill.site);
    if (prefill.date) setWorkDate(prefill.date);
    if (prefill.shift) setShiftId(prefill.shift);
    if (prefill.reason) setReason(prefill.reason);
  }, [query]);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!byQr && !emp) return setFormErr('Chọn nhân sự cần điều động.');
    const r = await postDispatch({
      ...(byQr ? { qrToken: qr.trim() } : { employeeId: emp?.id }),
      toSiteId,
      workDate,
      shiftTemplateId: shiftId,
      reason: reason.trim(),
      ...(replaces ? { replacesEmployeeId: replaces.id } : {}),
      ...(exception ? { exceptionApproved: true, exceptionReason: exception.trim() } : {}),
    });
    if (r.kind === 'unmet') {
      setUnmet(r.unmet);
      return setFormErr(r.message);
    }
    if (r.kind === 'error') return setFormErr(r.message);
    setUnmet(null);
    setException('');
    const data = r.data;
    if (prefill?.alert) {
      const err = await sendJson('POST', `/api/alerts/${prefill.alert}/reassign`, { dispatchId: data.id });
      if (err) setFormErr(`Đã tạo lệnh nhưng chưa gắn vào yêu cầu: ${err}`);
    }
    // Tạo xong mở ngay bản xem lệnh để in/tải PDF.
    setForm(false);
    list.reload();
    setOpenId(data.id);
  }

  async function act(id: string, what: 'confirm' | 'cancel') {
    const err = await sendJson('POST', `/api/dispatches/${id}/${what}`);
    setActionErr(err ?? '');
    list.reload();
  }

  return (
    <>
      <PageHeader
        scoped
        title="Điều động"
        sub="Người trong phạm vi của bạn có hiệu lực ngay; người của đơn vị khác chờ bên quản lý xác nhận. Mỗi lệnh có hiệu lực cho đúng một ca của một ngày (từ lúc mở chấm vào đến lúc khóa công của ca); hết khung đó lệnh tự hết hiệu lực. Điều nhiều ngày thì tạo lệnh cho từng ngày."
        actions={
          <>
            <Select
              className="input w-auto"
              value={view}
              onChange={(e) => setView(e.target.value)}
              aria-label="Xem theo"
            >
              {VIEWS.map(([v, l]) => (
                <option key={v} value={v}>
                  {v === 'to_confirm' ? withCount(l, nToConfirm) : l}
                </option>
              ))}
            </Select>
            <button className="btn btn-accent" onClick={() => setForm((f) => !f)}>
              <Plus size={15} /> Lệnh điều động
            </button>
          </>
        }
      />
      {form ? (
        <div className="mb-4">
          <Seg
            value={tab}
            onChange={setTab}
            options={[
              ['find', 'Tìm người theo khu vực'],
              ['single', 'Một người (theo tên / mã QR thẻ)'],
            ]}
          />
        </div>
      ) : null}
      {returnTo ? (
        <p className="mb-2 text-[14px]">
          <a className="underline" href={returnTo.href}>
            ← Quay lại {returnTo.label}
          </a>
        </p>
      ) : null}
      {form && tab === 'find' && (!query?.get('new') || prefill) ? (
        <DispatchFinder
          key={query ? 'q' : 'init'}
          onDone={list.reload}
          prefill={prefill}
          returnTo={returnTo}
        />
      ) : null}
      {form && tab === 'single' ? (
        <form onSubmit={create} className="glass mb-4 grid gap-3 p-4 lg:p-5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="text-[14px] sm:col-span-2 lg:col-span-3">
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
            <label className="text-[14px] sm:col-span-2">
              Mã QR thẻ
              <input
                className="input mt-1"
                value={qr}
                onChange={(e) => setQr(e.target.value)}
                required
                minLength={8}
                maxLength={64}
              />
            </label>
          ) : (
            <div className="sm:col-span-2">
              <EmployeePicker label="Nhân sự điều động" value={emp} onChange={setEmp} />
            </div>
          )}
          <label className="text-[14px]">
            Mục tiêu nhận
            <div className="mt-1">
              <SitePicker value={toSiteId} onChange={setToSiteId} />
            </div>
          </label>
          <label className="text-[14px]">
            Ngày công
            <input
              type="date"
              className="input mt-1"
              value={workDate}
              onChange={(e) => setWorkDate(e.target.value)}
              required
            />
          </label>
          <label className="text-[14px]">
            Ca
            <Select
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
            </Select>
          </label>
          <div className="sm:col-span-2 lg:col-span-1">
            <EmployeePicker
              label="Thay nhân sự (in trong lệnh, không bắt buộc)"
              value={replaces}
              onChange={setReplaces}
            />
          </div>
          <label className="text-[14px] sm:col-span-2 lg:col-span-3">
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
            <p role="alert" className="text-[14px] text-red-700 sm:col-span-2 lg:col-span-3">
              {formErr}
            </p>
          ) : null}
          {unmet?.length ? (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-3 sm:col-span-2 lg:col-span-3">
              <UnmetList unmet={unmet} />
              {canException ? (
                <label className="mt-2 block text-[13px]">
                  Lý do duyệt ngoại lệ (ít nhất 5 ký tự), sau đó bấm Tạo lệnh lần nữa
                  <input
                    className="input mt-1"
                    value={exception}
                    onChange={(e) => setException(e.target.value)}
                    maxLength={255}
                  />
                </label>
              ) : (
                <p className="mt-2 text-[13px]">Cần người có quyền duyệt ngoại lệ để điều người này.</p>
              )}
            </div>
          ) : null}
        </form>
      ) : null}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {CHIPS.map(([c, l]) => (
          <button
            key={c}
            type="button"
            onClick={() => setChip(c)}
            className={`btn !px-3 !py-1 ${chip === c ? 'btn-accent' : ''}`}
          >
            {l} ({count(c)})
          </button>
        ))}
      </div>
      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <input
          className="input"
          placeholder="Tìm tên nhân sự"
          value={fEmp}
          onChange={(e) => setFEmp(e.target.value)}
          aria-label="Nhân sự"
        />
        <SitePicker value={fSite} onChange={setFSite} activeOnly={false} placeholder="Lọc theo mục tiêu nhận" />
        <input type="date" className="input" value={dFrom} onChange={(e) => setDFrom(e.target.value)} aria-label="Từ ngày" />
        <input type="date" className="input" value={dTo} onChange={(e) => setDTo(e.target.value)} aria-label="Đến ngày" />
      </div>
      <StateNote loading={list.loading && !list.data} error={list.error || actionErr}>
        <DataTable
          rows={rows}
          rowKey={(d) => d.id}
          onRowClick={(d) => setOpenId(d.id)}
          empty="Không có lệnh điều động nào khớp bộ lọc."
          columns={[
            {
              key: 'employee',
              header: 'Nhân sự',
              cell: (d) => d.employee.fullName,
              sort: (d) => d.employee.fullName,
              className: 'font-semibold whitespace-nowrap',
            },
            {
              key: 'replaces',
              header: 'Thay',
              cell: (d) => d.replaces?.fullName ?? '–',
              className: 'whitespace-nowrap',
            },
            { key: 'from', header: 'Từ mục tiêu', cell: (d) => d.fromSite?.name ?? '–' },
            { key: 'to', header: 'Đến mục tiêu', cell: (d) => d.toSite.name, sort: (d) => d.toSite.name },
            {
              key: 'time',
              header: 'Hiệu lực',
              cell: (d) => `${fmt(d.fromAt)} → ${fmt(d.toAt)}`,
              sort: (d) => d.fromAt,
              className: ' text-xs whitespace-nowrap',
            },
            {
              key: 'reason',
              header: 'Lý do',
              cell: (d) => (
                <>
                  {d.reason ?? ''}
                  <UnmetBadge unmet={d.standardUnmet} exceptionReason={d.exceptionReason} />
                </>
              ),
              className: 'min-w-[180px] text-soft',
            },
            {
              key: 'status',
              header: 'Trạng thái',
              cell: (d) => <Pill cls={effective(d)[1]}>{effective(d)[0]}</Pill>,
              sort: (d) => d.status,
            },
            {
              key: 'act',
              header: '',
              cell: (d) => (
                <span className="flex gap-1.5 whitespace-nowrap" onClick={(ev) => ev.stopPropagation()}>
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
      {openId ? (
        <DetailDrawer title="Lệnh điều động nhân sự" width={900} onClose={() => setOpenId(null)}>
          <DispatchDetail id={openId} embedded />
        </DetailDrawer>
      ) : null}
    </>
  );
}
