'use client';

import { useWorkUnit } from './work-unit';
import { ChevronLeft, ChevronRight, Download, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { apiFetch } from '../lib/auth';
import { downloadFile, readError, sendJson, useApi } from '../lib/use-api';
import { StateNote } from './ui';
import { Select } from './select';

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
type Emp = { id: string; code: string; fullName: string };
type Entry = {
  id: string;
  workDate: string;
  shift: { id: string; code: string };
  employee: { id: string; fullName: string };
  status: string;
  absence?: 'leave' | 'absent' | 'swapped' | null;
  absenceNote?: string | null;
};
type Report = {
  employees: number;
  toCreate: number;
  toCancel: number;
  unchanged: number;
  ignoredPast: number;
  errors: { row: number; column?: string; message: string }[];
  committed: boolean;
};

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const pad = (n: number) => String(n).padStart(2, '0');
const todayVN = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function monthDays(month: string): string[] {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${pad(i + 1)}`);
}

export function RosterMonth({ canWrite }: { canWrite: boolean }) {
  const [month, setMonth] = useState(() => todayVN().slice(0, 7));
  const [siteId, setSiteId] = useState('');
  const days = useMemo(() => monthDays(month), [month]);
  const today = todayVN();
  const { scoped } = useWorkUnit();
  const sites = useApi<Page<Site>>(scoped('/api/sites?pageSize=200&isActive=true'));
  const shifts = useApi<Shift[]>('/api/shift-templates');
  const emps = useApi<Page<Emp>>(
    siteId ? `/api/employees?pageSize=200&siteId=${siteId}&status=active` : null,
  );
  const roster = useApi<Entry[]>(
    siteId ? `/api/roster?from=${days[0]}&to=${days[days.length - 1]}&siteId=${siteId}` : null,
  );
  const [msg, setMsg] = useState('');
  type Draft = { workDate: string; postId?: string; shiftTemplateId: string; employeeId: string };
  type Shortage = { date: string; postName: string; shiftCode: string; missing: number };
  const [draft, setDraft] = useState<Draft[] | null>(null);
  const [shortages, setShortages] = useState<Shortage[]>([]);
  const [draftEmps, setDraftEmps] = useState<Emp[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkShift, setBulkShift] = useState('');
  const [bulkDow, setBulkDow] = useState<Set<number>>(new Set([1, 2, 3, 4, 5, 6]));
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);

  const activeShifts = (shifts.data ?? []).filter((s) => s.isActive);
  const entries = (roster.data ?? []).filter((e) => e.status !== 'cancelled');
  const rows = useMemo(() => {
    const m = new Map<string, { id: string; name: string; code?: string }>();
    for (const e of draftEmps) m.set(e.id, { id: e.id, name: e.fullName, code: e.code });
    for (const e of emps.data?.items ?? []) m.set(e.id, { id: e.id, name: e.fullName, code: e.code });
    for (const e of entries)
      if (!m.has(e.employee.id)) m.set(e.employee.id, { id: e.employee.id, name: e.employee.fullName });
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [emps.data, entries, draftEmps]);
  const cellOf = (empId: string, d: string) =>
    entries.filter((e) => e.employee.id === empId && e.workDate === d);

  function shiftMonth(n: number) {
    const [y, m] = month.split('-').map(Number) as [number, number];
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`);
    setReport(null);
    setCopy(null);
  }

  async function setCell(empId: string, d: string, shiftId: string) {
    setMsg('');
    for (const e of cellOf(empId, d)) {
      const err = await sendJson('DELETE', `/api/roster/${e.id}`);
      if (err) return setMsg(err);
    }
    if (shiftId) {
      const err = await sendJson('POST', '/api/roster', {
        entries: [{ workDate: d, siteId, shiftTemplateId: shiftId, employeeId: empId }],
      });
      if (err) setMsg(err);
    }
    roster.reload();
  }

  async function upload(commit: boolean) {
    if (!file || !siteId) return;
    setBusy(true);
    setMsg('');
    try {
      const res = await apiFetch(
        `/api/roster/month-import?siteId=${siteId}&month=${month}&commit=${commit ? 1 : 0}`,
        {
          method: 'POST',
          headers: { 'content-type': XLSX },
          body: file,
        },
      );
      if (res.status === 400) {
        const b = (await res.json().catch(() => null)) as { report?: Report; message?: string } | null;
        if (b?.report) return setReport(b.report);
        return setMsg(b?.message ?? 'Có lỗi xảy ra, vui lòng thử lại.');
      }
      if (!res.ok) return setMsg(await readError(res));
      setReport((await res.json()) as Report);
      if (commit) {
        setFile(null);
        if (fileRef.current) fileRef.current.value = '';
        roster.reload();
      }
    } finally {
      setBusy(false);
    }
  }

  const [copy, setCopy] = useState<{ toCreate: number; unchanged: number; committed: boolean } | null>(null);
  async function copyPrev(commit: boolean) {
    setBusy(true);
    setMsg('');
    try {
      const res = await apiFetch(
        `/api/roster/month-copy?siteId=${siteId}&month=${month}&commit=${commit ? 1 : 0}`,
        {
          method: 'POST',
        },
      );
      if (!res.ok) return setMsg(await readError(res));
      setCopy((await res.json()) as typeof copy);
      if (commit) roster.reload();
    } finally {
      setBusy(false);
    }
  }

  const cellsFor = (empIds: string[]) =>
    empIds.flatMap((empId) =>
      days
        .filter(
          (d) =>
            d >= today &&
            bulkDow.has(new Date(`${d}T00:00:00Z`).getUTCDay()) &&
            cellOf(empId, d).length === 0,
        )
        .map((d) => ({ workDate: d, siteId, shiftTemplateId: bulkShift, employeeId: empId })),
    );
  const bulkCount = bulkShift ? cellsFor([...picked]).length : 0;
  async function runAutofill() {
    setMsg('');
    setBusy(true);
    try {
      const res = await apiFetch(`/api/roster/month-autofill?siteId=${siteId}&month=${month}`, {
        method: 'POST',
      });
      if (!res.ok) return setMsg(await readError(res));
      const b = (await res.json()) as {
        entries: Draft[];
        shortages: Shortage[];
        employees: Emp[];
        noRequirements: boolean;
      };
      if (b.noRequirements)
        return setMsg('Mục tiêu chưa có định biên cho vị trí nào. Khai báo ở trang Định biên trước.');
      setDraft(b.entries);
      setShortages(b.shortages);
      setDraftEmps(b.employees);
      if (!b.entries.length && !b.shortages.length) setMsg('Định biên đã đủ, không cần xếp thêm.');
    } finally {
      setBusy(false);
    }
  }
  async function saveDraft() {
    if (!draft) return;
    setMsg('');
    for (let i = 0; i < draft.length; i += 500) {
      const err = await sendJson('POST', '/api/roster', { entries: draft.slice(i, i + 500) });
      if (err) {
        roster.reload();
        return setMsg(err);
      }
    }
    setDraft(null);
    setShortages([]);
    roster.reload();
  }
  const draftCell = (empId: string, d: string) =>
    draft?.find((x) => x.employeeId === empId && x.workDate === d);
  function editDraft(empId: string, d: string, shiftId: string) {
    setDraft((cur) => {
      const rest = (cur ?? []).filter((x) => !(x.employeeId === empId && x.workDate === d));
      return shiftId ? [...rest, { workDate: d, shiftTemplateId: shiftId, employeeId: empId }] : rest;
    });
  }

  async function applyBulk() {
    setMsg('');
    const all = cellsFor([...picked]);
    for (let i = 0; i < all.length; i += 500) {
      const err = await sendJson('POST', '/api/roster', { entries: all.slice(i, i + 500) });
      if (err) {
        roster.reload();
        return setMsg(err);
      }
    }
    setPicked(new Set());
    roster.reload();
  }

  const siteName = sites.data?.items.find((s) => s.id === siteId)?.name ?? '';
  return (
    <>
      <div className="glass mb-3 flex flex-wrap items-center gap-2 p-3">
        <Select
          className="input w-auto min-w-[220px]"
          value={siteId}
          onChange={(e) => {
            setSiteId(e.target.value);
            setReport(null);
            setCopy(null);
            setPicked(new Set());
          }}
          aria-label="Mục tiêu"
        >
          <option value="">Chọn mục tiêu…</option>
          {(sites.data?.items ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <button className="btn" aria-label="Tháng trước" onClick={() => shiftMonth(-1)}>
          <ChevronLeft size={15} />
        </button>
        <input
          type="month"
          className="input w-auto"
          value={month}
          onChange={(e) => e.target.value && (setMonth(e.target.value), setReport(null), setCopy(null))}
        />
        <button className="btn" aria-label="Tháng sau" onClick={() => shiftMonth(1)}>
          <ChevronRight size={15} />
        </button>
        <button
          className="btn ml-auto"
          disabled={!siteId}
          onClick={async () =>
            setMsg(
              (await downloadFile(
                `/api/roster/month-export?siteId=${siteId}&month=${month}`,
                `lich-ca-${month}.xlsx`,
              )) ?? '',
            )
          }
        >
          <Download size={15} /> Tải file Excel
        </button>
      </div>
      {canWrite && siteId ? (
        <div className="glass mb-3 flex flex-wrap items-center gap-2 p-3 text-[13px]">
          <button className="btn" disabled={busy} onClick={() => void copyPrev(false)}>
            Sao chép từ 4 tuần trước
          </button>
          {copy ? (
            <>
              <span>
                {copy.committed ? 'Đã thêm' : 'Sẽ thêm'} <b>{copy.toCreate}</b> ca (đã có sẵn {copy.unchanged}
                ). Chỉ thêm, không hủy ca đang có; từ hôm nay trở đi.
              </span>
              {!copy.committed && copy.toCreate > 0 ? (
                <button className="btn btn-accent" disabled={busy} onClick={() => void copyPrev(true)}>
                  Xác nhận ghi
                </button>
              ) : null}
            </>
          ) : (
            <span className="text-muted">Mỗi ngày lấy ca của cùng thứ cách đó 4 tuần.</span>
          )}
        </div>
      ) : null}
      {canWrite && siteId ? (
        <div className="glass mb-3 p-3 text-[13px]">
          <div className="flex flex-wrap items-center gap-2">
            <Upload size={15} />
            <span>Nhập lịch từ Excel (file tải ở trên, đã sửa):</span>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setReport(null);
              }}
            />
            <button className="btn" disabled={!file || busy} onClick={() => void upload(false)}>
              Xem trước
            </button>
            {report && !report.committed && report.errors.length === 0 ? (
              <button className="btn btn-accent" disabled={busy} onClick={() => void upload(true)}>
                Xác nhận ghi
              </button>
            ) : null}
          </div>
          {report ? (
            <div className="mt-2">
              <p>
                {report.employees} nhân viên: thêm <b>{report.toCreate}</b> ca, hủy <b>{report.toCancel}</b>{' '}
                ca, giữ {report.unchanged}
                {report.ignoredPast ? `, bỏ qua ${report.ignoredPast} ô ngày đã qua` : ''}.{' '}
                {report.committed ? <b className="text-green-700">Đã ghi.</b> : null}
              </p>
              {report.errors.length ? (
                <ul role="alert" className="mt-1 max-h-40 list-disc overflow-auto pl-5 text-red-700">
                  {report.errors.slice(0, 50).map((e, i) => (
                    <li key={i}>
                      {e.row ? `Dòng ${e.row}: ` : ''}
                      {e.message}
                    </li>
                  ))}
                  {report.errors.length > 50 ? <li>… và {report.errors.length - 50} lỗi khác</li> : null}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {canWrite && siteId ? (
        <div className="glass mb-3 flex flex-wrap items-center gap-2 p-3 text-[13px]">
          <button className="btn" disabled={busy || draft !== null} onClick={() => void runAutofill()}>
            Tự xếp theo định biên
          </button>
          {draft ? (
            <>
              <span>
                Bản nháp: <b>{draft.length}</b> ca (ô màu vàng, sửa được). Chưa lưu.
              </span>
              <button className="btn btn-accent" disabled={!draft.length} onClick={() => void saveDraft()}>
                Lưu bản nháp
              </button>
              <button
                className="btn"
                onClick={() => {
                  setDraft(null);
                  setShortages([]);
                }}
              >
                Bỏ bản nháp
              </button>
            </>
          ) : (
            <span className="text-muted">
              Chia nhân viên biên chế vào ca theo định biên, tôn trọng ca theo hợp đồng ở hồ sơ nhân sự.
            </span>
          )}
          {shortages.length ? (
            <details className="w-full text-red-700">
              <summary>
                Còn thiếu {shortages.reduce((n, x) => n + x.missing, 0)} người ở {shortages.length} ca: cần
                điều động thêm
              </summary>
              <ul className="mt-1 max-h-40 list-disc overflow-auto pl-5">
                {shortages.slice(0, 100).map((x, i) => (
                  <li key={i}>
                    {x.date.split('-').reverse().join('/')} · {x.postName} · ca {x.shiftCode}: thiếu{' '}
                    {x.missing}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}
      {canWrite && siteId ? (
        <div className="glass mb-3 flex flex-wrap items-center gap-3 p-3 text-[13px]">
          <b>Xếp hàng loạt</b>
          <select
            className="input w-auto"
            value={bulkShift}
            onChange={(e) => setBulkShift(e.target.value)}
            aria-label="Ca"
          >
            <option value="">Chọn ca…</option>
            {activeShifts.map((sh) => (
              <option key={sh.id} value={sh.id}>
                {sh.name} ({sh.startTime}–{sh.endTime})
              </option>
            ))}
          </select>
          {[1, 2, 3, 4, 5, 6, 0].map((w) => (
            <label key={w} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={bulkDow.has(w)}
                onChange={() => {
                  const n = new Set(bulkDow);
                  if (n.has(w)) n.delete(w);
                  else n.add(w);
                  setBulkDow(n);
                }}
              />
              {DOW[w]}
            </label>
          ))}
          <button
            className="btn btn-accent"
            disabled={!bulkShift || !picked.size || !bulkCount}
            onClick={() => void applyBulk()}
          >
            Xếp {bulkCount || ''} ca cho {picked.size} người
          </button>
          <span className="text-muted">Tick nhân viên ở cột trái. Chỉ điền ô trống từ hôm nay trở đi.</span>
        </div>
      ) : null}
      {msg ? (
        <p role="alert" className="mb-2 text-[13px] text-red-700">
          {msg}
        </p>
      ) : null}
      {!siteId ? (
        <p className="glass p-6 text-center text-muted">Chọn mục tiêu để xem lịch ca cả tháng.</p>
      ) : (
        <StateNote loading={roster.loading || emps.loading} error={roster.error || emps.error}>
          <div className="glass overflow-x-auto">
            <table className="border-collapse">
              <thead>
                <tr>
                  <th className="th sticky left-0 z-10 min-w-[170px] bg-white">
                    {canWrite && rows.length ? (
                      <input
                        type="checkbox"
                        className="mr-1.5"
                        aria-label="Chọn tất cả"
                        checked={picked.size === rows.length}
                        onChange={() =>
                          setPicked(picked.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)))
                        }
                      />
                    ) : null}
                    {siteName}
                  </th>
                  {days.map((d) => {
                    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
                    return (
                      <th
                        key={d}
                        className={`th px-0.5 text-center ${wd === 0 || wd === 6 ? 'text-red-700' : ''}`}
                      >
                        {Number(d.slice(8))}
                        <div className="text-[10px] font-normal">{DOW[wd]}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="td sticky left-0 bg-white font-semibold">
                      {canWrite ? (
                        <input
                          type="checkbox"
                          className="mr-1.5"
                          aria-label={`Chọn ${r.name}`}
                          checked={picked.has(r.id)}
                          onChange={() => {
                            const n = new Set(picked);
                            if (n.has(r.id)) n.delete(r.id);
                            else n.add(r.id);
                            setPicked(n);
                          }}
                        />
                      ) : null}
                      {r.name}
                      {r.code ? (
                        <span className="ml-1 font-mono text-[11px] font-normal text-muted">{r.code}</span>
                      ) : null}
                    </td>
                    {days.map((d) => {
                      const cs = cellOf(r.id, d);
                      const editable = canWrite && d >= today && cs.length <= 1;
                      const off = cs.find((c) => c.absence === 'leave' || c.absence === 'absent');
                      return (
                        <td
                          key={d}
                          className={`td p-0.5 text-center ${off ? (off.absence === 'leave' ? 'bg-amber-100' : 'bg-red-100') : ''}`}
                          title={
                            off
                              ? (off.absenceNote ?? (off.absence === 'leave' ? 'Nghỉ phép' : 'Nghỉ'))
                              : undefined
                          }
                        >
                          {draftCell(r.id, d) ? (
                            <Select
                              className="w-[46px] rounded-[2px] bg-amber-200 text-center text-[12px]"
                              aria-label={`Bản nháp ${r.name} ngày ${d}`}
                              value={draftCell(r.id, d)?.shiftTemplateId ?? ''}
                              onChange={(e) => editDraft(r.id, d, e.target.value)}
                            >
                              <option value="">Bỏ</option>
                              {activeShifts.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.code}
                                </option>
                              ))}
                            </Select>
                          ) : editable ? (
                            <Select
                              className="w-[46px] bg-transparent text-center text-[12px]"
                              aria-label={`${r.name} ngày ${d}`}
                              value={cs[0]?.shift.id ?? ''}
                              onChange={(e) => void setCell(r.id, d, e.target.value)}
                            >
                              <option value="">·</option>
                              {activeShifts.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.code}
                                </option>
                              ))}
                            </Select>
                          ) : (
                            <span className="text-[12px] text-brand-700">
                              {cs
                                .map((c) => (c.absence === 'leave' ? `${c.shift.code}·P` : c.shift.code))
                                .join(',')}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={days.length + 1} className="td py-8 text-center text-muted">
                      Mục tiêu chưa có nhân viên biên chế.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted">
            Chỉ sửa được từ hôm nay trở đi. Ô có nhiều ca hoặc ca đã qua: xem ở lưới tuần hoặc nhập bằng
            Excel.
          </p>
        </StateNote>
      )}
    </>
  );
}
