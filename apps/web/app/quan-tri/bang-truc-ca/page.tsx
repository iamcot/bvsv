'use client';

import { useWorkUnit } from '../../../components/work-unit';
import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Kpi, PageHeader, Pill, StateNote } from '../../../components/ui';
import { ALERT_KIND, ALERT_STATUS, fmtDuration, minutesSince, type AlertItem } from '../../../lib/alerts';
import { useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';
import { link, useQuery } from '../../../lib/return-to';

type Site = { id: string; code: string; name: string };
type Post = {
  postId: string | null;
  name: string;
  required: number | null;
  rostered: number;
  checkedIn: number;
  checkedOut: number;
  gap: number | null;
};
type Person = {
  rosterEntryId: string;
  employeeId: string;
  fullName: string;
  postId: string | null;
  source?: 'plan' | 'dispatch' | 'swap';
  absence?: 'leave' | 'absent' | 'swapped' | null;
  dispatch?: { id: string; status: string; fromSiteName: string | null } | null;
  state: 'not_in' | 'in' | 'out';
  outOfRangeM?: number | null;
  inAt: string | null;
  outAt: string | null;
};
type Shift = {
  workDate: string;
  shift: { id: string; code: string; name: string; startTime: string; endTime: string };
  canCheckIn: boolean;
  canCheckOut: boolean;
  locked: boolean;
  posts: Post[];
  people: Person[];
};
type Board = {
  site: { id: string; code: string; name: string; isSingleGuard: boolean };
  serverNow: string;
  shifts: Shift[];
};

const STATE = { in: ['Đã vào', 'p-ok'], out: ['Đã ra', 'p-idle'], not_in: ['Chưa vào', 'p-bad'] } as const;
const fmtTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Ho_Chi_Minh',
      })
    : '–';
const GROUPS = [
  { source: 'plan', title: 'Theo lịch xếp ca' },
  { source: 'dispatch', title: 'Điều động tới' },
  { source: 'swap', title: 'Trực thay (đổi ca)' },
] as const;
const fmtDate = (d: string) => d.split('-').reverse().join('/');

export default function LiveBoardPage() {
  const { scoped } = useWorkUnit();
  const sites = useApi<{ items: Site[] }>(scoped('/api/sites?pageSize=200&isActive=true'));
  const [siteId, setSiteId] = useState('');
  const query = useQuery();
  useEffect(() => {
    const s = query?.get('site');
    if (s) setSiteId(s);
  }, [query]);
  const list = sites.data?.items ?? [];
  const current = siteId || list[0]?.id || '';
  const board = useApi<Board>(current ? `/api/attendance/sites/${current}/board` : null);
  const { reload } = board;
  const alerts = useApi<{ items: AlertItem[] }>(
    current ? `/api/alerts?active=true&siteId=${current}&pageSize=20` : null,
  );
  const { reload: reloadAlerts } = alerts;

  // Tự làm mới mỗi 30 giây (realtime SSE sẽ thay ở P4-03).
  useEffect(() => {
    const t = setInterval(() => {
      reload();
      reloadAlerts();
    }, 30_000);
    return () => clearInterval(t);
  }, [reload, reloadAlerts]);

  const shifts = board.data?.shifts ?? [];
  const all = shifts.flatMap((s) => s.posts);
  const required = all.reduce((n, p) => n + (p.required ?? 0), 0);
  const checkedIn = all.reduce((n, p) => n + p.checkedIn, 0);
  const gaps = all.reduce((n, p) => n + (p.gap ?? 0), 0);
  const notIn = shifts.flatMap((s) => s.people).filter((p) => p.state === 'not_in').length;

  return (
    <>
      <PageHeader
        scoped
        title="Bảng trực ca"
        sub={
          board.data
            ? `Cập nhật ${fmtTime(board.data.serverNow)} (giờ máy chủ), tự làm mới mỗi 30 giây.`
            : 'Chọn một mục tiêu để xem ca hiện tại và định biên.'
        }
        actions={
          <>
            <Select
              className="input w-auto max-w-[260px]"
              value={current}
              onChange={(e) => setSiteId(e.target.value)}
              aria-label="Mục tiêu"
            >
              {list.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <button className="btn" onClick={reload} aria-label="Làm mới">
              <RefreshCw size={15} />
            </button>
          </>
        }
      />
      <StateNote loading={sites.loading || (board.loading && !board.data)} error={sites.error || board.error}>
        {list.length === 0 ? (
          <div className="glass p-8 text-center text-muted">Chưa có mục tiêu trong phạm vi của bạn.</div>
        ) : null}
        {board.data ? (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi
                label="Đã vào"
                value={required ? `${checkedIn} / ${required}` : checkedIn}
                hint={required ? 'so với định biên' : 'chưa cấu hình định biên'}
              />
              <Kpi label="Thiếu so định biên" value={gaps} />
              <Kpi label="Chưa vào theo lịch" value={notIn} />
              <Kpi label="Ca đang theo dõi" value={shifts.length} />
            </div>
            {(alerts.data?.items ?? []).length ? (
              <div className="glass mb-4 p-3.5">
                <h2 className="hud mb-2">Cảnh báo đang mở tại mục tiêu này</h2>
                {(alerts.data?.items ?? []).map((a) => (
                  <div
                    key={a.id}
                    className={`mb-2 flex items-center gap-2.5 rounded-[2px] border-l-[3px] p-2.5 text-[13px] ${a.status === 'open' ? 'border-red-600 bg-red-100/50' : 'border-amber-500 bg-amber-100/50'}`}
                  >
                    <b>{ALERT_KIND[a.kind] ?? a.kind}</b>
                    {a.kind === 'post_gap' ? (
                      <span className="text-muted">
                        thiếu {a.missing ?? '?'} · tích lũy {fmtDuration(a.gapMinutes)}
                      </span>
                    ) : null}
                    <span className="ml-auto flex items-center gap-2 font-mono text-xs">
                      <span className={`pill ${ALERT_STATUS[a.status][1]}`}>{ALERT_STATUS[a.status][0]}</span>
                      {fmtDuration(minutesSince(a.openedAt))}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
            {shifts.length === 0 ? (
              <div className="glass p-8 text-center text-muted">
                Không có ca nào đang trong khung chấm tại mục tiêu này.
              </div>
            ) : null}
            <div className="space-y-4">
              {shifts.map((s) => (
                <section key={`${s.workDate}-${s.shift.id}`} className="glass overflow-hidden">
                  <header className="flex flex-wrap items-center gap-2 border-b border-[var(--c-line)] bg-brand-500/8 px-3.5 py-2.5">
                    <b>{s.shift.name}</b>
                    <span className="font-mono text-xs text-muted">
                      {s.shift.startTime}–{s.shift.endTime} · {fmtDate(s.workDate)}
                    </span>
                    <span className="flex gap-2 text-xs">
                      <a className="underline" href={link('/quan-tri/phan-ca', { site: current })}>
                        Phân ca
                      </a>
                      <a className="underline" href={link('/quan-tri/dinh-bien', { site: current })}>
                        Định biên
                      </a>
                      {s.posts.some((p) => p.gap) ? (
                        <a
                          className="font-semibold text-red-700 underline"
                          href={link('/quan-tri/dieu-dong', {
                            new: '1',
                            site: current,
                            date: s.workDate,
                            shift: s.shift.id,
                            from: `/quan-tri/bang-truc-ca?site=${current}`,
                            fromLabel: 'Bảng trực ca',
                          })}
                        >
                          Điều động người bù
                        </a>
                      ) : null}
                    </span>
                    <span className="ml-auto flex gap-1.5">
                      {s.canCheckIn ? <Pill cls="p-ok">Đang mở chấm vào</Pill> : null}
                      {s.canCheckOut ? <Pill cls="p-warn">Đang mở chấm ra</Pill> : null}
                      {s.locked ? <Pill cls="p-idle">Đã khóa</Pill> : null}
                    </span>
                  </header>
                  <div className="grid gap-4 p-3.5 lg:grid-cols-2">
                    <div>
                      <h2 className="hud mb-2">Vị trí / định biên</h2>
                      {s.posts.map((p) => (
                        <div key={p.postId ?? 'none'} className="mb-2.5">
                          <div className="flex items-center justify-between text-[13px]">
                            <span className="font-medium">{p.name}</span>
                            <span className="font-mono text-xs">
                              {p.checkedIn}/{p.required ?? '–'}
                              {p.gap ? (
                                <span className="ml-2">
                                  <Pill cls="p-bad">thiếu {p.gap}</Pill>
                                </span>
                              ) : null}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-[1px] bg-track">
                            <i
                              className="block h-full"
                              style={{
                                width: `${p.required ? Math.min(100, (p.checkedIn / p.required) * 100) : p.rostered ? (p.checkedIn / p.rostered) * 100 : 0}%`,
                                background: p.gap ? '#dc2626' : '#16a34a',
                              }}
                            />
                          </div>
                        </div>
                      ))}
                      {s.posts.length === 0 ? (
                        <p className="text-[13px] text-muted">Mục tiêu chưa có vị trí.</p>
                      ) : null}
                    </div>
                    <div>
                      {GROUPS.map((gr) => {
                        const list = s.people.filter((p) => (p.source ?? 'plan') === gr.source);
                        if (!list.length && gr.source !== 'plan') return null;
                        return (
                          <div key={gr.source} className="mb-3">
                            <h2 className="hud mb-2">
                              {gr.title} ({list.length})
                            </h2>
                            <ul className="text-[13px]">
                              {list.map((p) => {
                                const post = s.posts.find((x) => x.postId === p.postId && p.postId);
                                return (
                                  <li
                                    key={p.rosterEntryId}
                                    className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-[rgb(150_120_40/0.12)] py-1.5 first:border-0"
                                  >
                                    <span className="font-medium">{p.fullName}</span>
                                    <span className="text-xs text-muted">
                                      {post ? post.name : 'chưa gán vị trí'}
                                    </span>
                                    {p.absence === 'swapped' ? (
                                      <span className="text-xs text-violet-700">đã đổi ca</span>
                                    ) : p.absence ? (
                                      <span className="text-xs text-amber-700">
                                        {p.absence === 'leave' ? 'nghỉ có phép' : 'nghỉ không phép'}
                                      </span>
                                    ) : null}
                                    {p.outOfRangeM != null ? (
                                      <span
                                        className="text-amber-700"
                                        title={`Chấm ngoài bán kính, cách mục tiêu ${p.outOfRangeM} m`}
                                      >
                                        ⚠ {p.outOfRangeM} m
                                      </span>
                                    ) : null}
                                    <span className="ml-auto font-mono text-xs text-muted">
                                      {fmtTime(p.inAt)} → {fmtTime(p.outAt)}
                                    </span>
                                    <Pill cls={STATE[p.state][1]}>{STATE[p.state][0]}</Pill>
                                    {p.dispatch ? (
                                      <a
                                        className="w-full text-xs text-sky-700 underline"
                                        href={link(`/quan-tri/dieu-dong/${p.dispatch.id}`, {
                                          from: `/quan-tri/bang-truc-ca?site=${current}`,
                                          fromLabel: 'Bảng trực ca',
                                        })}
                                      >
                                        Lệnh điều động
                                        {p.dispatch.fromSiteName ? ` từ ${p.dispatch.fromSiteName}` : ''}
                                        {p.dispatch.status === 'draft' ? ' (chờ xác nhận)' : ''}
                                      </a>
                                    ) : null}
                                  </li>
                                );
                              })}
                              {list.length === 0 ? (
                                <li className="text-muted">Chưa xếp ai vào ca này.</li>
                              ) : null}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </section>
              ))}
            </div>
          </>
        ) : null}
      </StateNote>
    </>
  );
}
