'use client';

import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { RosterMonth } from '../../../components/roster-month';
import { PageHeader, StateNote } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';

type Page<T> = { items: T[]; total: number };
type Site = { id: string; code: string; name: string };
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
  const [view, setView] = useState<'week' | 'month'>('week');
  const tabs = (
    <div className="mb-3 flex gap-1" role="tablist">
      {(['week', 'month'] as const).map((v) => (
        <button
          key={v}
          role="tab"
          aria-selected={view === v}
          className={`btn ${view === v ? 'btn-accent' : ''}`}
          onClick={() => setView(v)}
        >
          {v === 'week' ? 'Theo tuần' : 'Theo tháng và Excel'}
        </button>
      ))}
    </div>
  );
  return view === 'month' ? (
    <>
      <PageHeader title="Phân ca" sub="Lịch ca cả tháng theo mục tiêu; xuất và nhập bằng Excel." />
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

  const sites = useApi<Page<Site>>('/api/sites?pageSize=200&isActive=true');
  const shifts = useApi<Shift[]>('/api/shift-templates');
  const roster = useApi<Entry[]>(`/api/roster?from=${from}&to=${to}`);

  const [open, setOpen] = useState(false);
  const [siteId, setSiteId] = useState('');
  const [date, setDate] = useState(from);
  const [shiftId, setShiftId] = useState('');
  const [empId, setEmpId] = useState('');
  const [formErr, setFormErr] = useState('');
  const [actionErr, setActionErr] = useState('');
  const emps = useApi<Page<Emp>>(
    open && siteId ? `/api/employees?pageSize=200&siteId=${siteId}&status=active` : null,
  );

  const active = (roster.data ?? []).filter((e) => e.status !== 'cancelled');
  const cell = (sid: string, day: string) => active.filter((e) => e.siteId === sid && e.workDate === day);
  const siteList = sites.data?.items ?? [];

  async function add(e: FormEvent) {
    e.preventDefault();
    const err = await sendJson('POST', '/api/roster', {
      entries: [{ workDate: date, siteId, shiftTemplateId: shiftId, employeeId: empId }],
    });
    if (err) return setFormErr(err);
    setFormErr('');
    setEmpId('');
    roster.reload();
  }
  async function cancel(id: string) {
    const err = await sendJson('DELETE', `/api/roster/${id}`);
    setActionErr(err ?? '');
    if (!err) roster.reload();
  }

  return (
    <>
      <PageHeader
        title="Phân ca"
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
        <form onSubmit={add} className="glass mb-4 grid gap-2 p-3.5 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-[13px]">
            Mục tiêu
            <Select
              className="input mt-1"
              value={siteId}
              onChange={(e) => {
                setSiteId(e.target.value);
                setEmpId('');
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
          <label className="text-[13px]">
            Ngày
            <input
              type="date"
              className="input mt-1"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </label>
          <label className="text-[13px]">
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
          <label className="text-[13px]">
            Nhân sự (đang biên chế tại mục tiêu)
            <Select
              className="input mt-1"
              value={empId}
              onChange={(e) => setEmpId(e.target.value)}
              required
              disabled={!siteId}
            >
              <option value="">{emps.loading ? 'Đang tải…' : 'Chọn…'}</option>
              {(emps.data?.items ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </Select>
          </label>
          <div className="flex items-end">
            <button type="submit" className="btn btn-accent">
              Xếp
            </button>
          </div>
          {formErr ? (
            <p role="alert" className="text-[13px] text-red-700 sm:col-span-2 lg:col-span-5">
              {formErr}
            </p>
          ) : null}
        </form>
      ) : null}
      <StateNote loading={sites.loading || roster.loading} error={sites.error || roster.error || actionErr}>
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
                    <div className="font-mono text-[11px] font-normal text-muted">{s.code}</div>
                  </td>
                  {days.map((d) => (
                    <td key={iso(d)} className="td min-w-[110px] align-top">
                      {cell(s.id, iso(d)).map((en) => (
                        <div
                          key={en.id}
                          className="mb-1 flex items-start gap-1 rounded-[2px] bg-brand-100 px-1.5 py-1 text-[11.5px] leading-tight text-brand-700"
                        >
                          <span className="flex-1">
                            <b>{en.employee.fullName}</b>
                            <br />
                            <span className="font-mono text-[10.5px]">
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
                    Chưa có mục tiêu trong phạm vi của bạn.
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
