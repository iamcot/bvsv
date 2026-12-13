'use client';

import { App } from 'antd';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth-provider';
import { Seg } from '../antd-inputs';
import { EmployeePicker, type EmployeeOption } from '../employee-picker';
import { RosterMonth } from '../roster-month';
import { SitePicker } from '../site-picker';
import { DayTimeline, type Ghost } from './day-timeline';
import { SiteCoverage } from './site-coverage';
import { Kpi, KpiRow, PageHeader } from '../ui';

const Note = ({ children, bad }: { children: React.ReactNode; bad?: boolean }) => (
  <div className={`glass mb-3 p-3 text-[14px] ${bad ? 'text-red-600' : ''}`}>{children}</div>
);
import {
  NO_POST,
  addDaysIso,
  buildRows,
  dowLabel,
  findViolations,
  groupEntries,
  monthDays,
  requiredOn,
  slotKey,
  todayVn,
  warnAdd,
  weekDays,
  type Entry,
  type Post,
  type Req,
  type Row,
  type ShiftT,
} from '@bvsv/shared';
import { link, useQuery } from '../../lib/return-to';
import { matches } from '../../lib/text';
import { sendJson, useApi } from '../../lib/use-api';

type Page<T> = { items: T[]; total: number };
type Emp = { id: string; fullName: string; code?: string; orgUnit?: { name: string } };

type Mode = 'post' | 'site' | 'day';
const shortName = (n: string) => n.split(' ').slice(-2).join(' ');
const dm = (ymd: string) => `${ymd.slice(8)}/${ymd.slice(5, 7)}`;

/** Trang Lịch trực: xếp NGƯỜI vào từng ô định biên (vị trí gác × ca × ngày) của một mục tiêu. */
export function LichTrucPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const canWrite = can('roster.write');
  const query = useQuery();
  const [siteId, setSiteId] = useState('');
  useEffect(() => {
    const s = query?.get('site');
    if (s) setSiteId(s);
  }, [query]);

  const today = todayVn();
  const [mode, setMode] = useState<Mode>('post');
  const [tools, setTools] = useState(false);
  const [cDay, setCDay] = useState(today);
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const [view, setView] = useState<'week' | 'month'>('week');
  const [anchor, setAnchor] = useState(today);
  const days = useMemo(
    () => (view === 'week' ? weekDays(anchor) : monthDays(anchor.slice(0, 7))),
    [view, anchor],
  );
  const from = days[0]!;
  const dayC = days.includes(cDay) ? cDay : (days.find((d) => d >= today) ?? days[0]!);
  const to = days[days.length - 1]!;
  const step = (dir: 1 | -1) => {
    if (view === 'week') setAnchor(addDaysIso(anchor, 7 * dir));
    else {
      const [y, m] = anchor.slice(0, 7).split('-').map(Number) as [number, number];
      const d = new Date(Date.UTC(y, m - 1 + dir, 1));
      setAnchor(d.toISOString().slice(0, 10));
    }
  };

  const posts = useApi<Post[]>(siteId ? `/api/sites/${siteId}/posts` : null);
  const reqs = useApi<Req[]>(siteId ? `/api/sites/${siteId}/requirements` : null);
  const shifts = useApi<ShiftT[]>('/api/shift-templates');
  const roster = useApi<Entry[]>(siteId ? `/api/roster?from=${from}&to=${to}&siteId=${siteId}` : null);
  const emps = useApi<Page<Emp>>(
    siteId ? `/api/employees?pageSize=200&siteId=${siteId}&status=active` : null,
  );
  const [extra, setExtra] = useState<EmployeeOption[]>([]);
  useEffect(() => setExtra([]), [siteId]);

  // Chỉ định biên sinh từ hợp đồng mới cho biết cần bao nhiêu người; dòng nhập tay không dùng để xếp lịch.
  const reqList = useMemo(() => (reqs.data ?? []).filter((r) => r.contractLineId), [reqs.data]);
  const manualIgnored = (reqs.data ?? []).filter((r) => !r.contractLineId && r.headcount > 0).length;
  const entries = useMemo(() => (roster.data ?? []).filter((e) => e.status !== 'cancelled'), [roster.data]);
  const rows = useMemo(
    () => buildRows(posts.data ?? [], reqList, shifts.data ?? [], entries),
    [posts.data, reqList, shifts.data, entries],
  );
  const grouped = useMemo(() => groupEntries(entries), [entries]);
  const violations = useMemo(() => findViolations(entries, from), [entries, from]);
  const vSet = useMemo(() => new Set(violations.map((v) => `${v.employeeId}|${v.workDate}`)), [violations]);
  const need = (r: Row, d: string) => requiredOn(reqList, r.post.id, r.shift.id, d);
  const filled = (r: Row, d: string) => grouped.get(slotKey(r.post.id, r.shift.id, d)) ?? [];

  const stats = useMemo(() => {
    let missing = 0;
    let over = 0;
    let shared = 0;
    const gaps: { row: Row; day: string; miss: number }[] = [];
    for (const r of rows)
      for (const d of days) {
        const n = requiredOn(reqList, r.post.id, r.shift.id, d);
        const c = (grouped.get(slotKey(r.post.id, r.shift.id, d)) ?? []).length;
        if (d >= today) {
          if (c < n) {
            missing += n - c;
            gaps.push({ row: r, day: d, miss: n - c });
          } else if (c > n) over += c - n;
        }
      }
    const per = new Map<string, number>();
    for (const e of entries) {
      const k = `${e.employee.id}|${e.workDate}|${e.post?.id ?? NO_POST}`;
      per.set(k, (per.get(k) ?? 0) + 1);
    }
    for (const n of per.values()) if (n > 1) shared++;
    return { missing, over, shared, gaps };
  }, [rows, days, reqList, grouped, entries, today]);

  // --- chọn ô ---
  const [sel, setSel] = useState<{ rk: string; days: string[] } | null>(null);
  const anchorDay = useRef<string | null>(null);
  const dragging = useRef(false);
  const range = (a: string, b: string) => {
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    return days.filter((d) => d >= lo && d <= hi && d >= today);
  };
  const pickCell = (r: Row, d: string, extend: boolean) => {
    if (d < today) {
      message.info('Ngày đã qua: sửa công chỉ qua đơn giải trình.');
      return false;
    }
    if (extend && sel?.rk === r.key && anchorDay.current)
      setSel({ rk: r.key, days: range(anchorDay.current, d) });
    else {
      anchorDay.current = d;
      setSel({ rk: r.key, days: [d] });
    }
    return true;
  };
  useEffect(() => {
    const up = () => (dragging.current = false);
    window.addEventListener('mouseup', up);
    return () => window.removeEventListener('mouseup', up);
  }, []);
  useEffect(() => setSel(null), [siteId, view, anchor]);

  const selRow = rows.find((r) => r.key === sel?.rk) ?? null;
  const siblings = selRow ? rows.filter((r) => r.post.id === selRow.post.id && r.key !== selRow.key) : [];
  const [share, setShare] = useState<Set<string>>(new Set());
  useEffect(() => setShare(new Set()), [sel?.rk]);
  const [cq, setCq] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const pool = useMemo(() => {
    const m = new Map<string, Emp>();
    for (const e of emps.data?.items ?? []) m.set(e.id, e);
    for (const e of extra) m.set(e.id, e);
    return [...m.values()];
  }, [emps.data, extra]);

  const byEmp = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of entries) m.set(e.employee.id, [...(m.get(e.employee.id) ?? []), e]);
    return m;
  }, [entries]);

  const targets = useMemo(
    () => (selRow ? [selRow, ...siblings.filter((s) => share.has(s.shift.id))] : []),
    [selRow, siblings, share],
  );
  const selDays = (sel?.days ?? []).filter((d) => d >= today);

  const candidates = useMemo(() => {
    if (!selRow) return [];
    return pool
      .filter((e) => matches(`${e.fullName} ${e.code ?? ''}`, cq))
      .map((e) => {
        const mine = byEmp.get(e.id) ?? [];
        const busyAlready = selDays.some((d) =>
          targets.some((t) => mine.some((x) => x.workDate === d && x.shift.id === t.shift.id)),
        );
        const warns = busyAlready
          ? []
          : [
              ...new Set(
                selDays.flatMap((d) =>
                  targets.flatMap((t) =>
                    warnAdd(mine, from, { workDate: d, postId: t.post.id, shift: t.shift }),
                  ),
                ),
              ),
            ];
        return { e, busyAlready, warns };
      })
      .sort(
        (a, b) =>
          Number(a.busyAlready) - Number(b.busyAlready) ||
          a.warns.length - b.warns.length ||
          a.e.fullName.localeCompare(b.e.fullName),
      )
      .slice(0, 40);
  }, [pool, cq, byEmp, selRow, selDays, targets, from]);

  async function postEntries(
    out: { workDate: string; siteId: string; postId?: string; shiftTemplateId: string; employeeId: string }[],
  ): Promise<boolean> {
    setBusy(true);
    const e = await sendJson('POST', '/api/roster', { entries: out });
    setBusy(false);
    if (e) {
      setErr(e);
      message.error(e);
      return false;
    }
    setErr('');
    roster.reload();
    return true;
  }
  const entryFor = (empId: string, t: Row, d: string) => ({
    workDate: d,
    siteId,
    ...(t.post.id === NO_POST ? {} : { postId: t.post.id }),
    shiftTemplateId: t.shift.id,
    employeeId: empId,
  });
  /** Xếp một người vào các ô (vị trí × ca) và ngày đã chọn; ô đã đủ người theo định biên thì bỏ qua. */
  async function assignMany(empId: string, tg: Row[], dayList: string[]) {
    if (!canWrite) return;
    const out: ReturnType<typeof entryFor>[] = [];
    let full = 0;
    for (const d of dayList)
      for (const t of tg) {
        const cur = filled(t, d);
        if (cur.length >= need(t, d) || cur.some((x) => x.employee.id === empId)) {
          full++;
          continue;
        }
        out.push(entryFor(empId, t, d));
      }
    if (!out.length) {
      message.warning('Các ô đã chọn đã đủ người theo định biên.');
      return;
    }
    if (await postEntries(out))
      message.success(
        `Đã xếp ${out.length} ca${tg.length > 1 ? ' (một người dùng chung nhiều ca)' : ''}${full ? `, bỏ qua ${full} ô đã đủ người` : ''}.`,
      );
  }
  const assign = (empId: string) => selRow && assignMany(empId, targets, selDays);
  const dropOnRow = (empId: string, row: Row, shareAll: boolean) =>
    assignMany(empId, shareAll ? rows.filter((r) => r.post.id === row.post.id) : [row], [dayC]);
  const freeOn = (d: string) => pool.filter((e) => !(byEmp.get(e.id) ?? []).some((x) => x.workDate === d));
  const missingOn = (d: string) =>
    rows.reduce((n, r) => n + Math.max(0, need(r, d) - filled(r, d).length), 0);

  /** Gợi ý tự xếp cho một ngày: ưu tiên một người ôm các ca còn thiếu của cùng vị trí, tránh vi phạm. */
  function suggest() {
    if (dayC < today) return message.info('Ngày đã qua.');
    const used = new Set<string>();
    const out: Ghost[] = [];
    const ok = (id: string, r: Row) =>
      warnAdd(byEmp.get(id) ?? [], from, { workDate: dayC, postId: r.post.id, shift: r.shift }).length === 0;
    const pool2 = freeOn(dayC);
    const posts = new Map<string, Row[]>();
    for (const r of rows) posts.set(r.post.id, [...(posts.get(r.post.id) ?? []), r]);
    for (const rs of posts.values()) {
      const miss = rs.filter((r) => need(r, dayC) - filled(r, dayC).length > 0);
      if (miss.length > 1) {
        const c = pool2.find((e) => !used.has(e.id) && miss.every((r) => ok(e.id, r)));
        if (c) {
          used.add(c.id);
          miss.forEach((r) => out.push({ row: r, empId: c.id }));
        }
      }
      for (const r of rs) {
        let left = need(r, dayC) - filled(r, dayC).length - out.filter((g) => g.row.key === r.key).length;
        while (left > 0) {
          const c = pool2.find((e) => !used.has(e.id) && ok(e.id, r));
          if (!c) break;
          used.add(c.id);
          out.push({ row: r, empId: c.id });
          left--;
        }
      }
    }
    setGhosts(out);
    message.info(
      out.length
        ? `Gợi ý ${out.length} lượt xếp, đã tránh trùng giờ và nghỉ giữa ca. Bấm Áp dụng để lưu.`
        : 'Không có ô thiếu hoặc không còn người rảnh.',
    );
  }
  async function applyGhosts() {
    if (await postEntries(ghosts.map((g) => entryFor(g.empId, g.row, dayC)))) {
      message.success(`Đã áp dụng ${ghosts.length} lượt xếp.`);
      setGhosts([]);
    }
  }
  useEffect(() => setGhosts([]), [siteId, dayC, mode]);
  async function remove(id: string) {
    const e = await sendJson('DELETE', `/api/roster/${id}`);
    if (e) return setErr(e);
    setErr('');
    roster.reload();
  }
  async function clearCells() {
    if (!selRow) return;
    const ids = selDays.flatMap((d) => filled(selRow, d).map((x) => x.id));
    for (const id of ids) {
      const e = await sendJson('DELETE', `/api/roster/${id}`);
      if (e) return setErr(e);
    }
    roster.reload();
  }

  const loading = posts.loading || reqs.loading || roster.loading || shifts.loading;
  const hasReq = reqList.length > 0;
  const rangeLabel =
    view === 'week'
      ? `${dm(from)} – ${dm(to)}/${to.slice(0, 4)}`
      : `Tháng ${to.slice(5, 7)}/${to.slice(0, 4)}`;

  return (
    <>
      <PageHeader
        title="Lịch trực"
        sub="Xếp người vào từng ô định biên: vị trí gác × ca × ngày. Ca và số người cần lấy từ trang Định biên; không chọn ca."
        scoped
        actions={
          siteId ? (
            <>
              <a className="btn" href={link('/quan-tri/dinh-bien', { site: siteId })}>
                Xem định biên
              </a>
              <button className="btn" onClick={() => setTools(!tools)}>
                {tools ? 'Ẩn Excel và tự xếp' : 'Excel và tự xếp cả tháng'}
              </button>
            </>
          ) : null
        }
      />
      {tools ? <RosterMonth canWrite={canWrite} /> : null}
      <div className="glass mb-3 flex flex-wrap items-center gap-3 p-3">
        <Seg
          value={mode}
          onChange={(m) => {
            setMode(m);
            setSel(null);
          }}
          options={[
            ['post', 'Theo vị trí'],
            ['site', 'Theo mục tiêu'],
            ['day', 'Theo ngày'],
          ]}
        />
        {mode !== 'site' ? (
          <div className="min-w-[280px] flex-1">
            <SitePicker value={siteId} onChange={setSiteId} scoped placeholder="Chọn mục tiêu cần xếp lịch" />
          </div>
        ) : null}
        {mode === 'day' && siteId ? (
          <>
            <button className="btn btn-accent" onClick={suggest} disabled={!canWrite}>
              ✨ Gợi ý tự xếp
            </button>
            {ghosts.length ? (
              <>
                <button className="btn" onClick={() => void applyGhosts()} disabled={busy}>
                  ✔ Áp dụng {ghosts.length} gợi ý
                </button>
                <button className="btn" onClick={() => setGhosts([])}>
                  Hủy
                </button>
              </>
            ) : null}
          </>
        ) : null}
        <Seg
          value={view}
          onChange={setView}
          options={[
            ['week', 'Tuần'],
            ['month', 'Tháng'],
          ]}
        />
        <div className="flex items-center gap-1">
          <button className="btn" aria-label="Kỳ trước" onClick={() => step(-1)}>
            <ChevronLeft size={16} />
          </button>
          <button className="btn min-w-[150px]" onClick={() => setAnchor(today)}>
            {rangeLabel}
          </button>
          <button className="btn" aria-label="Kỳ sau" onClick={() => step(1)}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {mode === 'site' ? (
        <SiteCoverage
          days={days}
          today={today}
          shifts={shifts.data ?? []}
          onOpen={(id, d) => {
            setSiteId(id);
            setAnchor(d);
            setCDay(d);
            setMode('post');
          }}
        />
      ) : null}
      {mode !== 'site' && !siteId ? <Note>Chọn một mục tiêu để xem và xếp lịch trực.</Note> : null}
      {mode !== 'site' && siteId && (posts.error || reqs.error || roster.error) ? (
        <Note bad>{posts.error || reqs.error || roster.error}</Note>
      ) : null}
      {mode !== 'site' && siteId && manualIgnored ? (
        <Note>
          Có {manualIgnored} dòng định biên nhập tay không gắn hợp đồng, nên không có số người cần và không
          dùng để xếp lịch.
        </Note>
      ) : null}
      {mode !== 'site' && siteId && !loading && !hasReq && !rows.length ? (
        <Note>
          Mục tiêu chưa có số người cần từ hợp đồng nên chưa xếp lịch được.{' '}
          <a className="underline" href={link('/quan-tri/dinh-bien', { site: siteId })}>
            Sinh định biên từ hợp đồng
          </a>{' '}
          rồi quay lại.
        </Note>
      ) : null}

      {mode !== 'site' && siteId && rows.length ? (
        <>
          <KpiRow>
            <Kpi
              label="Thiếu so với định biên"
              value={`${stats.missing} người`}
              hint={`${stats.gaps.length} ô từ hôm nay`}
              tone={stats.missing ? 'bad' : 'ok'}
            />
            <Kpi
              label="Xếp thừa"
              value={`${stats.over} người`}
              hint="vượt định biên"
              tone={stats.over ? 'warn' : undefined}
            />
            <Kpi
              label="Vi phạm tiêu chuẩn"
              value={violations.length}
              hint="trùng giờ, nghỉ giữa ca, trực liền"
              tone={violations.length ? 'bad' : 'ok'}
            />
            <Kpi
              label="Dùng chung nhiều ca"
              value={stats.shared}
              hint="người ôm nhiều ca cùng vị trí trong ngày"
            />
          </KpiRow>
          {mode === 'day' ? (
            <DayTimeline
              rows={rows}
              days={days}
              day={dayC}
              setDay={setCDay}
              today={today}
              need={need}
              filled={filled}
              missingOn={missingOn}
              free={freeOn(dayC)}
              canWrite={canWrite}
              onDrop={(id, row, shareAll) => void dropOnRow(id, row, shareAll)}
              onRemove={(id) => void remove(id)}
              ghosts={ghosts}
            />
          ) : (
            <div className="grid items-start gap-3 lg:grid-cols-[1fr_320px]">
              <div className="glass overflow-auto" style={{ maxHeight: '70vh' }}>
                <table className="w-full border-separate border-spacing-0 text-[12px]">
                  <thead>
                    <tr>
                      <th className="th sticky left-0 top-0 z-30 min-w-[220px]">Vị trí gác × ca</th>
                      {days.map((d) => (
                        <th
                          key={d}
                          className={`th sticky top-0 z-20 min-w-[${view === 'week' ? 120 : 52}px] text-center ${d === today ? 'bg-amber-200 dark:bg-amber-900' : ''}`}
                          style={{ minWidth: view === 'week' ? 120 : 52, padding: '6px 4px' }}
                        >
                          {dowLabel(d)}
                          <br />
                          {view === 'week' ? dm(d) : d.slice(8)}
                        </th>
                      ))}
                    </tr>
                    <tr>
                      <th className="th sticky left-0 top-[52px] z-30 text-xs font-normal">
                        Thiếu / thừa người
                      </th>
                      {days.map((d) => {
                        let m = 0;
                        let o = 0;
                        if (d >= today)
                          for (const r of rows) {
                            const x = filled(r, d).length - need(r, d);
                            if (x < 0) m -= x;
                            else o += x;
                          }
                        return (
                          <th
                            key={d}
                            className={`th sticky top-[52px] z-20 text-center text-xs ${m ? 'text-red-600' : 'text-green-700'}`}
                            style={{ padding: '4px' }}
                          >
                            {d < today ? '🔒' : m ? `−${m}` : o ? `+${o}` : '✓'}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => {
                      const firstOfPost = i === 0 || rows[i - 1]!.post.id !== r.post.id;
                      return (
                        <tr key={r.key}>
                          <td
                            className="td sticky left-0 z-10 bg-[var(--c-surface)]"
                            style={{
                              padding: '4px 10px',
                              borderTop: firstOfPost ? '2px solid var(--c-split)' : undefined,
                            }}
                          >
                            <div className="h-[16px] overflow-hidden font-semibold">
                              {firstOfPost ? r.post.name : ''}
                            </div>
                            <div className="text-muted">
                              {r.shift.name} {r.shift.startTime}–{r.shift.endTime}
                            </div>
                          </td>
                          {days.map((d) => {
                            const n = need(r, d);
                            const list = filled(r, d);
                            const isSel = sel?.rk === r.key && sel.days.includes(d);
                            const lock = d < today;
                            const miss = n - list.length;
                            const state =
                              n === 0 && !list.length
                                ? 'na'
                                : list.length > n
                                  ? 'over'
                                  : list.length === 0
                                    ? 'empty'
                                    : miss > 0
                                      ? 'part'
                                      : 'ok';
                            const bad = list.some((x) => vSet.has(`${x.employee.id}|${d}`));
                            return (
                              <td
                                key={d}
                                data-testid="slot"
                                title={`${r.post.name} · ${r.shift.name} ${dm(d)}: ${list.length}/${n}`}
                                onMouseDown={(ev) => {
                                  if (state === 'na' || !canWrite) return;
                                  dragging.current = pickCell(r, d, ev.shiftKey);
                                  ev.preventDefault();
                                }}
                                onMouseEnter={() => {
                                  if (
                                    dragging.current &&
                                    sel?.rk === r.key &&
                                    anchorDay.current &&
                                    d >= today
                                  )
                                    setSel({ rk: r.key, days: range(anchorDay.current, d) });
                                }}
                                className={[
                                  'relative cursor-pointer select-none border-b border-r border-[var(--c-split)] align-top',
                                  state === 'na' ? 'cursor-default bg-black/5 text-center text-faint' : '',
                                  state === 'empty'
                                    ? 'bg-red-50 text-red-400 hover:bg-red-100 dark:bg-red-950/40'
                                    : '',
                                  state === 'ok' ? 'bg-amber-100 dark:bg-amber-950' : '',
                                  state === 'part'
                                    ? 'bg-amber-100 shadow-[inset_0_-3px_0_#dc2626] dark:bg-amber-950'
                                    : '',
                                  state === 'over' ? 'bg-blue-100 dark:bg-blue-950' : '',
                                  lock ? 'opacity-60' : '',
                                  isSel
                                    ? 'z-[1] ring-2 ring-inset ring-amber-500 !bg-amber-200/70 dark:!bg-amber-800/50'
                                    : '',
                                ].join(' ')}
                                style={{ height: 40, padding: '2px 3px' }}
                              >
                                {state === 'na' ? (
                                  '–'
                                ) : (
                                  <>
                                    {bad ? (
                                      <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-red-600" />
                                    ) : null}
                                    {list.length ? (
                                      list.slice(0, 2).map((x) => (
                                        <div key={x.id} className="truncate leading-tight">
                                          {shortName(x.employee.fullName)}
                                        </div>
                                      ))
                                    ) : (
                                      <div className="text-center leading-tight text-red-400">
                                        ＋<div className="text-[10px]">thiếu {miss}</div>
                                      </div>
                                    )}
                                    {list.length > 2 ? (
                                      <div className="leading-tight">+{list.length - 2}</div>
                                    ) : null}
                                    {miss > 0 && list.length ? (
                                      <div className="leading-tight text-red-600">thiếu {miss}</div>
                                    ) : null}
                                  </>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="glass p-3 text-[13px]" style={{ maxHeight: '70vh', overflow: 'auto' }}>
                {selRow ? (
                  <>
                    <div className="text-[14px] font-semibold">
                      {selRow.post.name} · {selRow.shift.name}
                    </div>
                    <div className="text-muted">
                      {selRow.shift.startTime}–{selRow.shift.endTime} ·{' '}
                      {selDays.length === 1
                        ? dm(selDays[0]!)
                        : `${selDays.length} ngày (${dm(selDays[0]!)} → ${dm(selDays[selDays.length - 1]!)})`}
                    </div>
                    <div className="mt-1">
                      Định biên: <b>cần {need(selRow, selDays[0]!)} người</b>/ca
                    </div>
                    {selDays.length === 1 ? (
                      <div className="my-2 flex flex-wrap gap-1.5">
                        {filled(selRow, selDays[0]!).map((x) => (
                          <span
                            key={x.id}
                            className="inline-flex items-center gap-1 rounded border border-[var(--c-line)] bg-surface px-2 py-0.5"
                          >
                            {x.employee.fullName}
                            {canWrite ? (
                              <button
                                aria-label="Gỡ"
                                className="font-bold text-red-600"
                                onClick={() => void remove(x.id)}
                              >
                                ×
                              </button>
                            ) : null}
                          </span>
                        ))}
                        {!filled(selRow, selDays[0]!).length ? (
                          <span className="text-muted">Chưa có ai</span>
                        ) : null}
                      </div>
                    ) : (
                      <div className="my-2">
                        <button className="btn" onClick={() => void clearCells()}>
                          Gỡ hết người khỏi các ô chọn
                        </button>
                      </div>
                    )}
                    {siblings.length ? (
                      <div className="my-2 rounded border border-dashed border-amber-500 bg-amber-50 p-2 dark:bg-amber-950">
                        <b>Dùng chung người</b> cho ca khác của vị trí này (một người ôm nhiều ca):
                        {siblings.map((s) => (
                          <label key={s.key} className="mt-1 flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={share.has(s.shift.id)}
                              onChange={() => {
                                const n = new Set(share);
                                if (n.has(s.shift.id)) n.delete(s.shift.id);
                                else n.add(s.shift.id);
                                setShare(n);
                              }}
                            />
                            {s.shift.name} ({s.shift.startTime}–{s.shift.endTime})
                          </label>
                        ))}
                      </div>
                    ) : null}
                    {err ? <div className="my-1 text-red-600">{err}</div> : null}
                    <div className="mt-2 font-semibold">Chọn người</div>
                    <input
                      className="input my-1 w-full"
                      placeholder="Tìm tên hoặc mã…"
                      value={cq}
                      onChange={(e) => setCq(e.target.value)}
                    />
                    <ul>
                      {candidates.map(({ e, busyAlready, warns }) => (
                        <li
                          key={e.id}
                          className={`mb-1.5 rounded border border-[var(--c-line)] p-2 ${busyAlready ? 'opacity-50' : 'cursor-pointer hover:bg-brand-500/15'}`}
                        >
                          <button
                            type="button"
                            disabled={busy || busyAlready || !canWrite}
                            className="w-full text-left"
                            onClick={() => void assign(e.id)}
                          >
                            <b>＋ {e.fullName}</b> <span className="text-muted">{e.code}</span>
                            {busyAlready ? (
                              <div className="text-muted">Đã có ca này trong các ngày chọn</div>
                            ) : null}
                            {warns.map((w) => (
                              <div key={w} className="text-amber-700">
                                ⚠ {w}
                              </div>
                            ))}
                          </button>
                        </li>
                      ))}
                      {!candidates.length ? (
                        <li className="text-muted">Không có nhân sự phù hợp trong biên chế mục tiêu.</li>
                      ) : null}
                    </ul>
                    <div className="mt-2">
                      <EmployeePicker
                        value={null}
                        label="Người ngoài biên chế mục tiêu"
                        onChange={(e) => e && setExtra((x) => (x.some((y) => y.id === e.id) ? x : [...x, e]))}
                      />
                    </div>
                    <div className="mt-3">
                      <button className="btn" onClick={() => setSel(null)}>
                        ← Về danh sách thiếu
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-[14px] font-semibold">Ô còn thiếu người ({stats.gaps.length})</div>
                    <div className="mb-2 text-muted">
                      {canWrite
                        ? 'Bấm một ô trong bảng (kéo ngang hoặc Shift+bấm để chọn nhiều ngày), hoặc bấm vào mục dưới đây.'
                        : 'Bạn chỉ có quyền xem lịch.'}
                    </div>
                    {stats.gaps.slice(0, 50).map((g) => (
                      <button
                        key={`${g.row.key}|${g.day}`}
                        type="button"
                        className="mb-1.5 block w-full rounded border border-[var(--c-line)] p-2 text-left hover:bg-brand-500/15"
                        onClick={() => {
                          anchorDay.current = g.day;
                          setSel({ rk: g.row.key, days: [g.day] });
                        }}
                      >
                        <b>
                          {dm(g.day)} · {g.row.post.name} · {g.row.shift.name}
                        </b>{' '}
                        <b className="text-red-600">thiếu {g.miss}</b>
                      </button>
                    ))}
                    {!stats.gaps.length ? (
                      <div className="text-green-700">Đủ người theo định biên.</div>
                    ) : null}
                    {violations.length ? (
                      <>
                        <div className="mt-3 text-[14px] font-semibold">Vi phạm ({violations.length})</div>
                        {violations.slice(0, 20).map((v, i) => (
                          <div key={i} className="mb-1 text-red-700">
                            ⚠ {dm(v.workDate)}:{' '}
                            {entries.find((e) => e.employee.id === v.employeeId)?.employee.fullName} ·{' '}
                            {v.message}
                          </div>
                        ))}
                      </>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          )}
        </>
      ) : null}
    </>
  );
}
