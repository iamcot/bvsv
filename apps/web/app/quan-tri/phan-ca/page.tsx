'use client';

import { useAllSites } from '../../../lib/use-all-sites';
import { useWorkUnit } from '../../../components/work-unit';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '../../../components/auth-provider';
import { RosterMonth } from '../../../components/roster-month';
import { PageHeader, StateNote } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';
import { useBranches } from '../../../components/form';
import { matches } from '../../../lib/text';
import { link, useQuery } from '../../../lib/return-to';
import { Seg } from '../../../components/antd-inputs';
import { App } from 'antd';

type Page<T> = { items: T[]; total: number };
type Site = { id: string; code: string; name: string; orgUnit?: { id: string; name: string } };
type Shift = {
  id: string;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
};
type Emp = { id: string; fullName: string; orgUnit?: { name: string } };
type Entry = {
  id: string;
  workDate: string;
  siteId: string;
  shift: { id: string; code: string; name: string; startTime: string; endTime: string };
  employee: { id: string; fullName: string };
  status: string;
};

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
function monday(d: Date) {
  const off = (d.getDay() + 6) % 7;
  return addDays(d, -off);
}
const DOW = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export default function RosterPage() {
  const { can } = useAuth();
  // ?view=lich-thang (mục menu "Lịch trực tuần, tháng"): mở sẵn lịch cả tháng.
  const qView = useSearchParams().get('view');
  const [view, setView] = useState<'week' | 'month'>(qView === 'lich-thang' ? 'month' : 'week');
  useEffect(() => {
    setView(qView === 'lich-thang' ? 'month' : 'week');
  }, [qView]);
  const tabs = (
    <div className="mb-4">
      <Seg
        value={view}
        onChange={setView}
        options={[
          ['week', 'Theo tuần'],
          ['month', 'Theo tháng và Excel'],
        ]}
      />
    </div>
  );
  return view === 'month' ? (
    <>
      <PageHeader title="Lịch trực" sub="Lịch ca cả tháng theo mục tiêu; xuất và nhập bằng Excel." scoped />
      {tabs}
      <RosterMonth canWrite={can('roster.write')} />
    </>
  ) : (
    <WeekRoster tabs={tabs} />
  );
}

function WeekRoster({ tabs }: { tabs: React.ReactNode }) {
  const { can } = useAuth();
  const [start, setStart] = useState(() => monday(new Date()));
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(start, i)), [start]);
  const from = iso(days[0]!);
  const to = iso(days[6]!);

  const { scoped } = useWorkUnit();
  const sites = useAllSites<Site>(scoped('/api/sites?isActive=true'));
  const shifts = useApi<Shift[]>('/api/shift-templates');
  const roster = useApi<Entry[]>(scoped(`/api/roster?from=${from}&to=${to}`));

  const [open, setOpen] = useState(false);
  const [siteId, setSiteId] = useState('');
  const [pickDays, setPickDays] = useState<Set<string>>(new Set());
  const [okMsg, setOkMsg] = useState('');
  const [shiftId, setShiftId] = useState('');
  const [pickEmps, setPickEmps] = useState<Set<string>>(new Set());
  const [formErr, setFormErr] = useState('');
  const { modal } = App.useApp();
  const emps = useApi<Page<Emp>>(
    open && siteId ? `/api/employees?pageSize=200&siteId=${siteId}&status=active` : null,
  );

  // Bộ lọc: chữ (mục tiêu/mã/nhân viên, không dấu), chi nhánh, ca, chỉ mục tiêu còn ngày trống.
  const branches = useBranches();
  const query = useQuery();
  const [fq, setFq] = useState('');
  const [fBranch, setFBranch] = useState('');
  const [fShift, setFShift] = useState('');
  const [fGaps, setFGaps] = useState(false);
  useEffect(() => {
    const s = query?.get('site');
    if (s) setFq(sites.data?.items.find((x) => x.id === s)?.name ?? '');
  }, [query, sites.data]);

  const active = (roster.data ?? []).filter(
    (e) => e.status !== 'cancelled' && (!fShift || e.shift.id === fShift),
  );
  const cell = (sid: string, day: string) =>
    active.filter(
      (e) =>
        e.siteId === sid && e.workDate === day && (!fq || matchSite(sid) || matches(e.employee.fullName, fq)),
    );
  const allSites = sites.data?.items ?? [];
  const matchSite = (sid: string) => {
    const s = allSites.find((x) => x.id === sid);
    return Boolean(s && (matches(s.name, fq) || matches(s.code, fq)));
  };
  const siteList = allSites.filter((s) => {
    if (fBranch && s.orgUnit?.id !== fBranch) return false;
    if (fq && !matchSite(s.id) && !active.some((e) => e.siteId === s.id && matches(e.employee.fullName, fq)))
      return false;
    if (fGaps && days.every((d) => active.some((e) => e.siteId === s.id && e.workDate === iso(d))))
      return false;
    return true;
  });
  const filtered = Boolean(fq || fBranch || fShift || fGaps);

  const todayIso = iso(new Date());
  // Mặc định chọn các ngày còn xếp được trong tuần đang xem (từ hôm nay trở đi).
  useEffect(() => {
    setPickDays(new Set(days.map(iso).filter((d) => d >= todayIso)));
  }, [from]);
  const toggle = (set: Set<string>, id: string) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  };

  async function add(e: FormEvent) {
    e.preventDefault();
    setOkMsg('');
    const entries = [...pickEmps].flatMap((employeeId) =>
      [...pickDays].map((workDate) => ({ workDate, siteId, shiftTemplateId: shiftId, employeeId })),
    );
    if (!entries.length) return setFormErr('Chọn ít nhất một nhân sự và một ngày.');
    if (entries.length > 500) return setFormErr('Tối đa 500 ca một lần; chọn bớt người hoặc ngày.');
    const err = await sendJson('POST', '/api/roster', { entries });
    if (err) return setFormErr(err);
    setFormErr('');
    setOkMsg(`Đã xếp ${entries.length} ca (ca đã có sẵn được giữ nguyên).`);
    setPickEmps(new Set());
    roster.reload();
  }
  async function cancel(id: string) {
    const err = await sendJson('DELETE', `/api/roster/${id}`);
    // Lỗi khi hủy ca hiện popup (không phải dải đỏ trên đầu trang).
    if (err) modal.error({ title: 'Không hủy được ca', content: err, okText: 'Đã hiểu', centered: true });
    else roster.reload();
  }

  return (
    <>
      <PageHeader
        scoped
        title="Lịch trực"
        sub={`Tuần ${days[0]!.getDate()}/${days[0]!.getMonth() + 1} – ${days[6]!.getDate()}/${days[6]!.getMonth() + 1}/${days[6]!.getFullYear()}. Chỉ xếp được từ hôm nay trở đi.`}
        actions={
          <>
            <button className="btn" aria-label="Tuần trước" onClick={() => setStart(addDays(start, -7))}>
              <ChevronLeft size={15} />
            </button>
            <button className="btn" onClick={() => setStart(monday(new Date()))}>
              Tuần này
            </button>
            <button className="btn" aria-label="Tuần sau" onClick={() => setStart(addDays(start, 7))}>
              <ChevronRight size={15} />
            </button>
            {can('roster.write') ? (
              <button className="btn btn-accent" onClick={() => setOpen((o) => !o)}>
                <Plus size={15} /> Xếp ca
              </button>
            ) : null}
          </>
        }
      />
      {tabs}
      {open ? (
        <form onSubmit={add} className="glass mb-4 grid gap-3 p-4 lg:p-5 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-[14px]">
            Mục tiêu
            <Select
              className="input mt-1"
              value={siteId}
              onChange={(e) => {
                setSiteId(e.target.value);
                setPickEmps(new Set());
              }}
              required
            >
              <option value="">Chọn…</option>
              {siteList.map((s) => (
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
          <div className="flex items-end">
            <button type="submit" className="btn btn-accent">
              Xếp {pickEmps.size * pickDays.size || ''} ca
            </button>
          </div>
          <fieldset className="text-[14px] sm:col-span-2 lg:col-span-3">
            <legend className="mb-1">Ngày trong tuần đang xem</legend>
            <div className="flex flex-wrap gap-3">
              {days.map((d, i) => {
                const v = iso(d);
                return (
                  <label key={v} className={`flex items-center gap-1 ${v < todayIso ? 'text-faint' : ''}`}>
                    <input
                      type="checkbox"
                      disabled={v < todayIso}
                      checked={pickDays.has(v)}
                      onChange={() => setPickDays(toggle(pickDays, v))}
                    />
                    {DOW[i]} {d.getDate()}/{d.getMonth() + 1}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <fieldset className="text-[14px] sm:col-span-2 lg:col-span-3">
            <legend className="mb-1">
              Nhân sự đang biên chế tại mục tiêu{' '}
              {emps.data?.items.length ? (
                <button
                  type="button"
                  className="ml-2 underline"
                  onClick={() =>
                    setPickEmps(
                      pickEmps.size === emps.data!.items.length
                        ? new Set()
                        : new Set(emps.data!.items.map((m) => m.id)),
                    )
                  }
                >
                  {pickEmps.size === emps.data.items.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                </button>
              ) : null}
            </legend>
            {!siteId ? <p className="text-muted">Chọn mục tiêu trước.</p> : null}
            {siteId && emps.loading ? <p className="text-muted">Đang tải…</p> : null}
            {siteId && !emps.loading && !emps.data?.items.length ? (
              <p className="text-muted">Mục tiêu chưa có nhân sự biên chế.</p>
            ) : null}
            <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-4">
              {(emps.data?.items ?? []).map((m) => (
                <label key={m.id} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={pickEmps.has(m.id)}
                    onChange={() => setPickEmps(toggle(pickEmps, m.id))}
                  />
                  {m.fullName}
                </label>
              ))}
            </div>
          </fieldset>
          {okMsg ? (
            <p role="status" className="text-[14px] text-green-700 sm:col-span-2 lg:col-span-3">
              {okMsg}
            </p>
          ) : null}
          {formErr ? (
            <p role="alert" className="text-[14px] text-red-700 sm:col-span-2 lg:col-span-3">
              {formErr}
            </p>
          ) : null}
        </form>
      ) : null}
      <div className="glass mb-4 grid gap-3 p-4 lg:p-5 sm:grid-cols-2 lg:grid-cols-5">
        <label className="text-[14px] lg:col-span-2">
          Tìm mục tiêu, mã hoặc nhân viên
          <input
            className="input mt-1"
            value={fq}
            onChange={(e) => setFq(e.target.value)}
            placeholder="Không cần gõ dấu"
          />
        </label>
        <label className="text-[14px]">
          Chi nhánh
          <Select className="input mt-1" value={fBranch} onChange={(e) => setFBranch(e.target.value)}>
            <option value="">Tất cả</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-[14px]">
          Ca
          <Select className="input mt-1" value={fShift} onChange={(e) => setFShift(e.target.value)}>
            <option value="">Tất cả</option>
            {(shifts.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </label>
        <div className="flex flex-col justify-end gap-1 text-[14px]">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={fGaps} onChange={(e) => setFGaps(e.target.checked)} />
            Chỉ mục tiêu còn ngày chưa xếp
          </label>
          {filtered ? (
            <button
              type="button"
              className="self-start text-xs underline"
              onClick={() => {
                setFq('');
                setFBranch('');
                setFShift('');
                setFGaps(false);
              }}
            >
              Xóa lọc ({siteList.length}/{allSites.length} mục tiêu)
            </button>
          ) : null}
        </div>
      </div>
      <StateNote loading={sites.loading || roster.loading} error={sites.error || roster.error}>
        <div className="glass overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="th">Mục tiêu</th>
                {days.map((d, i) => (
                  <th key={i} className="th text-center">
                    {DOW[i]} {d.getDate()}/{d.getMonth() + 1}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {siteList.map((s) => (
                <tr key={s.id}>
                  <td className="td min-w-[180px] font-semibold">
                    {s.name}
                    <div className="text-xs font-normal text-muted">{s.code}</div>
                    <div className="mt-1 flex gap-2 text-xs font-normal">
                      <a className="underline" href={link('/quan-tri/bang-truc-ca', { site: s.id })}>
                        Trực ca
                      </a>
                      <a className="underline" href={link('/quan-tri/dinh-bien', { site: s.id })}>
                        Định biên
                      </a>
                    </div>
                  </td>
                  {days.map((d) => (
                    <td key={iso(d)} className="td min-w-[110px] align-top">
                      {cell(s.id, iso(d)).map((en) => (
                        <div
                          key={en.id}
                          className="mb-1 flex items-start gap-1 rounded bg-brand-100 px-1.5 py-1 text-xs leading-tight text-brand-700"
                        >
                          <span className="flex-1">
                            <b>{en.employee.fullName}</b>
                            <br />
                            <span className="text-xs">
                              {en.shift.code} {en.shift.startTime}
                            </span>
                          </span>
                          {can('roster.write') ? (
                            <button aria-label="Hủy ca" onClick={() => void cancel(en.id)}>
                              <X size={12} />
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </td>
                  ))}
                </tr>
              ))}
              {siteList.length === 0 ? (
                <tr>
                  <td colSpan={8} className="td py-8 text-center text-muted">
                    {filtered ? 'Không có mục tiêu khớp bộ lọc.' : 'Chưa có mục tiêu trong phạm vi của bạn.'}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </StateNote>
    </>
  );
}
