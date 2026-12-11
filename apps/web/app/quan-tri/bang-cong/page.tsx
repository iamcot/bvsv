'use client';

import { useWorkUnit } from '../../../components/work-unit';
import { ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { PageHeader, Pill, StateNote } from '../../../components/ui';
import { downloadFile, useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';

type Cell = {
  shift: string;
  status: string;
  workUnits: number;
  workedMinutes: number;
  nightMinutes: number;
  lateMinutes: number;
  earlyMinutes: number;
  locked: boolean;
};
type Row = {
  employee: { id: string; code: string; fullName: string; unit: { code: string; name: string } };
  cells: Record<string, Cell[]>;
  totals: {
    workUnits: number;
    workedMinutes: number;
    nightMinutes: number;
    lateCount: number;
    absentCount: number;
    missingCount: number;
    pendingCount: number;
  };
};
type Grid = {
  from: string;
  to: string;
  holidays: { date: string; name: string; multiplier: number }[];
  items: Row[];
  total: number;
  page: number;
  pageSize: number;
};
type Unit = { id: string; kind: string; code: string; name: string };
type Trail = {
  employee: { fullName: string };
  workDate: string;
  shifts: {
    rosterEntryId: string;
    shift: { code: string; name: string };
    site: { name: string };
    source: string;
    day: { status: string; inAt: string | null; outAt: string | null; workUnits: number; locked: boolean }[];
    events: {
      id: string;
      kind: string;
      method: string;
      at: string;
      actor: { fullName: string | null };
      voided: boolean;
      note: string | null;
      hasPhoto: boolean;
      flags: string[] | null;
    }[];
  }[];
  requests: {
    id: string;
    code: string;
    type: string;
    status: string;
    reason: string;
    actions: {
      step: number;
      action: string;
      note: string | null;
      at: string;
      actor: { fullName: string | null };
    }[];
  }[];
};

const PAGE_SIZE = 50;
const STATUS: Record<string, { cls: string; label: string }> = {
  ok: { cls: 'bg-green-100 text-green-800', label: 'Đủ công' },
  late: { cls: 'bg-amber-100 text-amber-800', label: 'Đi muộn' },
  missing_in: { cls: 'bg-orange-100 text-orange-800', label: 'Thiếu chấm vào' },
  missing_out: { cls: 'bg-orange-100 text-orange-800', label: 'Thiếu chấm ra' },
  absent: { cls: 'bg-red-100 text-red-800', label: 'Vắng' },
  leave: { cls: 'bg-sky-100 text-sky-800', label: 'Nghỉ phép' },
  holiday: { cls: 'bg-brand-100 text-brand-700', label: 'Ngày lễ' },
  pending: {
    cls: 'bg-slate-100 text-slate-500 outline-dashed outline-1 outline-slate-400',
    label: 'Chưa có công',
  },
};
const SEVERITY = ['absent', 'missing_in', 'missing_out', 'late', 'pending', 'leave', 'holiday', 'ok'];
const worst = (cells: Cell[]) => SEVERITY.find((s) => cells.some((c) => c.status === s)) ?? 'ok';
/** Ô không có công: hiện ký hiệu theo trạng thái thay vì số 0 khó hiểu. */
const SYMBOL: Record<string, string> = {
  absent: 'V',
  missing_in: 'TC',
  missing_out: 'TC',
  leave: 'P',
  holiday: 'L',
};
const cellText = (cs: Cell[]) => {
  if (cs.every((c) => c.status === 'pending')) return '…';
  const units = cs.reduce((n, c) => n + c.workUnits, 0);
  if (units > 0) return fmtUnits(units);
  return SYMBOL[worst(cs)] ?? '0';
};
const fmtUnits = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
const fmtHours = (m: number) => `${Math.floor(m / 60)}g${String(m % 60).padStart(2, '0')}`;
const fmtAt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '–';
const ymd = (d: Date) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
const addDays = (s: string, n: number) => ymd(new Date(Date.parse(`${s}T00:00:00Z`) + n * 86400_000));
const todayVN = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
function monthRange(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return [`${month}-01`, ymd(new Date(Date.UTC(y, m, 0)))];
}
const dayList = (from: string, to: string) => {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 63; d = addDays(d, 1)) out.push(d);
  return out;
};

export default function TimesheetPage() {
  const { can } = useAuth();
  const [exportErr, setExportErr] = useState('');
  const [mode, setMode] = useState<'month' | 'day' | 'range'>('month');
  const [month, setMonth] = useState(() => todayVN().slice(0, 7));
  const [day, setDay] = useState(todayVN);
  const [rFrom, setRFrom] = useState(() => addDays(todayVN(), -6));
  const [rTo, setRTo] = useState(todayVN);
  const [unit, setUnit] = useState('');
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<{ id: string; name: string; date: string } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDq(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  const [from, to] = mode === 'month' ? monthRange(month) : mode === 'day' ? [day, day] : [rFrom, rTo];
  const valid =
    from <= to &&
    dayList(from, to).length <= 63 &&
    Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) <= 62 * 86400_000;
  const days = useMemo(() => dayList(from, to), [from, to]);
  const { scoped } = useWorkUnit();
  const units = useApi<Unit[]>('/api/org-units');
  const grid = useApi<Grid>(
    valid
      ? scoped(
          `/api/timesheet?from=${from}&to=${to}&page=${page}&pageSize=${PAGE_SIZE}${unit ? `&orgUnitId=${unit}` : ''}${dq.trim() ? `&q=${encodeURIComponent(dq.trim())}` : ''}`,
        )
      : null,
  );
  const trail = useApi<Trail>(sel ? `/api/timesheet/trail?employeeId=${sel.id}&workDate=${sel.date}` : null);
  const holidays = new Map((grid.data?.holidays ?? []).map((h) => [h.date, h.name]));
  const pages = Math.max(1, Math.ceil((grid.data?.total ?? 0) / PAGE_SIZE));
  const reset = () => setPage(1);

  function shiftMonth(n: number) {
    const [y, m] = month.split('-').map(Number) as [number, number];
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
    reset();
  }

  return (
    <>
      <PageHeader
        scoped
        title="Bảng công"
        sub={`${from.split('-').reverse().join('/')} – ${to.split('-').reverse().join('/')} · chọn theo tháng, theo ngày hoặc khoảng tùy ý (tối đa 63 ngày).`}
        actions={
          can('timesheet.export') ? (
            <button
              className="btn"
              disabled={!valid}
              onClick={async () =>
                setExportErr(
                  (await downloadFile(
                    scoped(
                      `/api/timesheet/export?from=${from}&to=${to}${unit ? `&orgUnitId=${unit}` : ''}${dq.trim() ? `&q=${encodeURIComponent(dq.trim())}` : ''}`,
                    ),
                    `bang-cong-${from}_${to}.xlsx`,
                  )) ?? '',
                )
              }
            >
              <Download size={15} /> Xuất Excel
            </button>
          ) : null
        }
      />
      {exportErr ? (
        <p role="alert" className="mb-2 text-[13px] text-red-700">
          {exportErr}
        </p>
      ) : null}
      <div className="glass mb-3 flex flex-wrap items-center gap-2 p-3">
        <Select
          className="input w-auto"
          value={mode}
          onChange={(e) => {
            setMode(e.target.value as typeof mode);
            reset();
          }}
          aria-label="Kiểu xem"
        >
          <option value="month">Theo tháng</option>
          <option value="day">Theo ngày</option>
          <option value="range">Khoảng tùy ý</option>
        </Select>
        {mode === 'month' ? (
          <>
            <button className="btn" aria-label="Tháng trước" onClick={() => shiftMonth(-1)}>
              <ChevronLeft size={15} />
            </button>
            <input
              type="month"
              className="input w-auto"
              value={month}
              onChange={(e) => e.target.value && (setMonth(e.target.value), reset())}
            />
            <button className="btn" aria-label="Tháng sau" onClick={() => shiftMonth(1)}>
              <ChevronRight size={15} />
            </button>
          </>
        ) : null}
        {mode === 'day' ? (
          <input
            type="date"
            className="input w-auto"
            value={day}
            onChange={(e) => e.target.value && (setDay(e.target.value), reset())}
          />
        ) : null}
        {mode === 'range' ? (
          <>
            <input
              type="date"
              className="input w-auto"
              value={rFrom}
              onChange={(e) => e.target.value && (setRFrom(e.target.value), reset())}
            />
            <span>→</span>
            <input
              type="date"
              className="input w-auto"
              value={rTo}
              onChange={(e) => e.target.value && (setRTo(e.target.value), reset())}
            />
          </>
        ) : null}
        <Select
          className="input w-auto max-w-[220px]"
          value={unit}
          onChange={(e) => {
            setUnit(e.target.value);
            reset();
          }}
          aria-label="Đơn vị"
        >
          <option value="">Mọi đơn vị</option>
          {(units.data ?? [])
            .filter((u) => u.kind !== 'company')
            .map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
        </Select>
        <div className="relative min-w-[180px] flex-1">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
          <input
            className="input pl-9"
            placeholder="Tìm tên nhân viên…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              reset();
            }}
          />
        </div>
      </div>
      {!valid ? (
        <p role="alert" className="mb-3 text-[13px] text-red-700">
          Khoảng ngày không hợp lệ (ngày kết thúc phải sau ngày bắt đầu, tối đa 63 ngày).
        </p>
      ) : null}

      <StateNote loading={grid.loading && !grid.data} error={grid.error}>
        <div className="glass overflow-x-auto p-3">
          <table className="border-collapse font-mono text-[11.5px]">
            <thead>
              <tr>
                <th className="th sticky left-0 z-10 bg-surface2">Nhân viên</th>
                {days.map((d) => (
                  <th
                    key={d}
                    title={holidays.get(d)}
                    className={`th !px-1 text-center ${holidays.has(d) ? '!text-brand-700 underline' : ''}`}
                  >
                    {Number(d.slice(8))}
                  </th>
                ))}
                {['Công', 'Giờ', 'Đêm', 'Muộn', 'Vắng', 'Thiếu'].map((h) => (
                  <th key={h} className="th">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(grid.data?.items ?? []).map((r) => (
                <tr key={r.employee.id}>
                  <td className="td sticky left-0 z-10 bg-surface font-sans whitespace-nowrap">
                    <b className="text-[12.5px]">{r.employee.fullName}</b>
                    <div className="text-[10.5px] text-muted">
                      {r.employee.code} · {r.employee.unit.name}
                    </div>
                  </td>
                  {days.map((d) => {
                    const cs = r.cells[d];
                    const active = sel?.id === r.employee.id && sel.date === d;
                    return (
                      <td
                        key={d}
                        className="!p-0.5 text-center"
                        style={{ borderTop: '1px solid rgb(150 120 40/.12)' }}
                      >
                        {cs?.length ? (
                          <button
                            onClick={() => setSel({ id: r.employee.id, name: r.employee.fullName, date: d })}
                            title={cs
                              .map((c) => `${c.shift}: ${STATUS[c.status]?.label ?? c.status}`)
                              .join('\n')}
                            className={`min-w-[28px] rounded-[2px] py-0.5 ${STATUS[worst(cs)]?.cls ?? ''} ${active ? 'ring-2 ring-ink-text' : ''}`}
                          >
                            {cellText(cs)}
                            {cs.every((c) => c.locked) ? '' : '·'}
                          </button>
                        ) : (
                          <span className="text-faint">–</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="td font-bold">{fmtUnits(r.totals.workUnits)}</td>
                  <td className="td">{fmtHours(r.totals.workedMinutes)}</td>
                  <td className="td">{fmtHours(r.totals.nightMinutes)}</td>
                  <td className="td">{r.totals.lateCount || ''}</td>
                  <td className="td">
                    {r.totals.absentCount ? <Pill cls="p-bad">{r.totals.absentCount}</Pill> : ''}
                  </td>
                  <td className="td">
                    {r.totals.missingCount ? <Pill cls="p-warn">{r.totals.missingCount}</Pill> : ''}
                  </td>
                </tr>
              ))}
              {grid.data && grid.data.items.length === 0 ? (
                <tr>
                  <td colSpan={days.length + 7} className="td py-8 text-center font-sans text-muted">
                    Không có dữ liệu công trong khoảng này.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-sans text-xs text-muted">
            {Object.entries(STATUS).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1.5">
                <i className={`inline-block size-3 rounded-[2px] ${v.cls}`} />
                {v.label}
                {SYMBOL[k] ? ` (${SYMBOL[k]})` : ''}
              </span>
            ))}
            <span>
              · số = số công trong ngày · … = chưa tới giờ chốt · dấu chấm sau ô: chưa khóa công, còn có thể
              đổi · 0 = đã có ca nhưng chưa có công
            </span>
          </div>
        </div>
        {pages > 1 ? (
          <div className="mt-3 flex items-center justify-between text-[13px]">
            <span className="font-mono text-xs text-muted">
              Trang {page}/{pages} · {grid.data?.total} nhân viên
            </span>
            <div className="flex gap-2">
              <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Trước
              </button>
              <button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Sau
              </button>
            </div>
          </div>
        ) : null}
      </StateNote>

      {sel ? (
        <div className="glass mt-4 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <b>
              {sel.name} · {sel.date.split('-').reverse().join('/')}
            </b>
            <button className="btn ml-auto !py-1" onClick={() => setSel(null)}>
              Đóng
            </button>
          </div>
          <StateNote loading={trail.loading && !trail.data} error={trail.error}>
            {(trail.data?.shifts ?? []).map((s) => (
              <div key={s.rosterEntryId} className="mt-3">
                <div className="text-[13px] font-semibold">
                  {s.shift.name} · {s.site.name}{' '}
                  {s.day.map((d, i) => (
                    <span key={i} className="font-mono text-xs font-normal text-muted">
                      [{STATUS[d.status]?.label ?? d.status}: {fmtAt(d.inAt)}→{fmtAt(d.outAt)},{' '}
                      {fmtUnits(d.workUnits)} công{d.locked ? ', đã khóa' : ''}]
                    </span>
                  ))}
                </div>
                <div className="mt-1 border-l-2 border-[var(--c-line)] pl-3 text-[13px]">
                  {s.events.map((e) => (
                    <p key={e.id} className={`mb-1.5 ${e.voided ? 'text-faint line-through' : ''}`}>
                      <b className="font-mono text-[11px] text-brand-700">{fmtAt(e.at)}</b> {e.kind} (
                      {e.method}) bởi {e.actor.fullName ?? 'hệ thống'}
                      {e.hasPhoto ? ' · có ảnh' : ''}
                      {e.note ? ` · ${e.note}` : ''}
                      {(Array.isArray(e.flags) ? e.flags : []).map((f) => (
                        <span key={f} className="ml-1">
                          <Pill cls="p-warn">{f}</Pill>
                        </span>
                      ))}
                    </p>
                  ))}
                  {s.events.length === 0 ? <p className="text-muted">Không có lượt chấm.</p> : null}
                </div>
              </div>
            ))}
            {(trail.data?.requests ?? []).map((r) => (
              <div key={r.id} className="mt-3 text-[13px]">
                <b>Đơn {r.code}</b> ({r.type}, {r.status}): {r.reason}
                {r.actions.map((a, i) => (
                  <p key={i} className="ml-3 text-xs text-muted">
                    Bước {a.step + 1}: {a.action} bởi {a.actor.fullName ?? '–'}
                    {a.note ? ` (${a.note})` : ''}
                  </p>
                ))}
              </div>
            ))}
          </StateNote>
        </div>
      ) : null}
    </>
  );
}
