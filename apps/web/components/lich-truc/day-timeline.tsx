'use client';

import type { Entry, Row } from '@bvsv/shared';
import { NO_POST, dowLabel } from '@bvsv/shared';
import { useMemo, useState } from 'react';

type Emp = { id: string; fullName: string; code?: string };
const dm = (ymd: string) => `${ymd.slice(8)}/${ymd.slice(5, 7)}`;
const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return h * 60 + m;
};
/** Đoạn vẽ trên trục 24 giờ (ca qua đêm tách hai đoạn: tối hôm đó và sáng hôm sau). */
function segs(startTime: string, endTime: string): [number, number][] {
  const a = mins(startTime);
  const b = mins(endTime);
  return b > a
    ? [[a, b]]
    : [
        [a, 1440],
        [0, b],
      ];
}

export type Ghost = { row: Row; empId: string };

/**
 * "Theo ngày": một ngày, mỗi vị trí gác là một làn, mỗi ca là một khối theo giờ trên trục 24 giờ.
 * Kéo người từ khay "Đang rảnh" thả vào khối ca; bật "dùng chung" để thả một lần vào mọi ca của vị trí.
 */
export function DayTimeline({
  rows,
  days,
  day,
  setDay,
  today,
  need,
  filled,
  missingOn,
  free,
  canWrite,
  onDrop,
  onRemove,
  ghosts,
}: {
  rows: Row[];
  days: string[];
  day: string;
  setDay: (d: string) => void;
  today: string;
  need: (r: Row, d: string) => number;
  filled: (r: Row, d: string) => Entry[];
  missingOn: (d: string) => number;
  free: Emp[];
  canWrite: boolean;
  onDrop: (empId: string, row: Row, shareAll: boolean) => void;
  onRemove: (entryId: string) => void;
  ghosts: Ghost[];
}) {
  const [shareAll, setShareAll] = useState(false);
  const [over, setOver] = useState('');
  const posts = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of rows) m.set(r.post.id, [...(m.get(r.post.id) ?? []), r]);
    return [...m.values()];
  }, [rows]);
  const locked = day < today;

  return (
    <div className="grid items-start gap-3 lg:grid-cols-[1fr_280px]">
      <div className="min-w-0">
        <div className="glass mb-3 flex gap-1.5 overflow-x-auto p-2">
          {days.map((d) => {
            const m = d < today ? 0 : missingOn(d);
            return (
              <button
                key={d}
                onClick={() => setDay(d)}
                className={`min-w-[52px] rounded border px-1 py-1 text-center ${d === day ? 'border-black bg-amber-100 dark:border-white dark:bg-amber-900' : 'border-[var(--c-line)]'}`}
              >
                <div className="text-[11px] text-muted">{dowLabel(d)}</div>
                <b>{d.slice(8)}</b>
                <div className={`text-[11px] ${d < today ? '' : m ? 'text-red-600' : 'text-green-700'}`}>
                  {d < today ? '🔒' : m ? `−${m}` : '✓'}
                </div>
              </button>
            );
          })}
        </div>
        <div className="glass overflow-x-auto p-3">
          <div style={{ minWidth: 720 }}>
            <div className="mb-1 grid grid-cols-[170px_1fr]">
              <span />
              <div className="relative h-4 text-[10px] text-muted">
                {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
                  <span key={h} className="absolute -translate-x-1/2" style={{ left: `${(h / 24) * 100}%` }}>
                    {String(h % 24).padStart(2, '0')}h
                  </span>
                ))}
              </div>
            </div>
            {posts.map((rs) => (
              <div key={rs[0]!.post.id} className="mb-2 grid grid-cols-[170px_1fr] items-stretch">
                <div className="pr-2 font-semibold">
                  {rs[0]!.post.name}
                  <div className="text-xs font-normal text-muted">
                    {rs.map((r) => `${need(r, day)}`).join('/')} người ·{' '}
                    {rs.map((r) => r.shift.name).join(' + ')}
                  </div>
                </div>
                <div
                  className="relative rounded border border-[var(--c-line)]"
                  style={{ height: 24 + rs.length * 0, minHeight: 84 }}
                >
                  {rs.map((r) => {
                    const n = need(r, day);
                    const list = filled(r, day);
                    const g = ghosts.filter((x) => x.row.key === r.key);
                    const c = list.length + g.length;
                    const key = `${r.key}|${day}`;
                    return segs(r.shift.startTime, r.shift.endTime).map(([a, b], i) => (
                      <div
                        key={`${key}${i}`}
                        onDragOver={(ev) => {
                          if (canWrite && !locked) {
                            ev.preventDefault();
                            setOver(key);
                          }
                        }}
                        onDragLeave={() => setOver('')}
                        onDrop={(ev) => {
                          ev.preventDefault();
                          setOver('');
                          const id = ev.dataTransfer.getData('text/plain');
                          if (id && canWrite && !locked) onDrop(id, r, shareAll);
                        }}
                        className={`absolute top-1 bottom-1 overflow-hidden rounded border p-1 text-[11px] ${
                          r.shift.startTime >= '18:00' || r.shift.endTime <= r.shift.startTime
                            ? 'bg-slate-600 text-white'
                            : 'bg-amber-200 text-black'
                        } ${n && c < n ? 'outline-dashed outline-2 outline-red-600' : ''} ${over === key ? 'ring-4 ring-black' : ''}`}
                        style={{ left: `${(a / 1440) * 100}%`, width: `${((b - a) / 1440) * 100}%` }}
                      >
                        {i === 0 ? (
                          <>
                            <b>{r.shift.name}</b>{' '}
                            <span
                              className={`rounded px-1 ${n && c < n ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-800'}`}
                            >
                              {c}/{n}
                            </span>
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              {list.map((x) => (
                                <span key={x.id} className="rounded-full bg-white/85 px-1.5 text-black">
                                  {x.employee.fullName.split(' ').slice(-2).join(' ')}
                                  {canWrite && !locked ? (
                                    <button
                                      aria-label="Gỡ"
                                      className="ml-0.5 font-bold text-red-600"
                                      onClick={() => onRemove(x.id)}
                                    >
                                      ×
                                    </button>
                                  ) : null}
                                </span>
                              ))}
                              {g.map((x) => {
                                const e = free.find((f) => f.id === x.empId);
                                return (
                                  <span
                                    key={x.empId}
                                    className="rounded-full border border-dashed px-1.5 opacity-70"
                                  >
                                    {(e?.fullName ?? '?').split(' ').slice(-2).join(' ')}?
                                  </span>
                                );
                              })}
                            </div>
                          </>
                        ) : (
                          <small>(tiếp)</small>
                        )}
                      </div>
                    ));
                  })}
                </div>
              </div>
            ))}
            {rows.some((r) => r.post.id === NO_POST) ? (
              <div className="text-xs text-muted">Có ca cũ chưa gán vị trí.</div>
            ) : null}
            <div className="mt-2 text-xs text-muted">
              Ca đêm vẽ hai đoạn vì qua nửa đêm nhưng thuộc ngày bắt đầu ca ({dm(day)}). Khối viền đỏ đứt là
              thiếu so với định biên.
            </div>
          </div>
        </div>
      </div>
      <div className="glass p-3 text-[13px]" style={{ maxHeight: '70vh', overflow: 'auto' }}>
        <div className="text-[14px] font-semibold">
          Đang rảnh ngày {dm(day)} ({free.length})
        </div>
        <label className="my-2 flex items-start gap-2 rounded border border-dashed border-amber-500 bg-amber-50 p-2 dark:bg-amber-950">
          <input type="checkbox" checked={shareAll} onChange={(e) => setShareAll(e.target.checked)} />
          <span>
            <b>Dùng chung nhiều ca</b>: thả một lần là xếp người đó vào mọi ca còn thiếu của vị trí.
          </span>
        </label>
        {locked ? <div className="text-amber-700">Ngày đã qua: chỉ xem, sửa qua đơn giải trình.</div> : null}
        {!locked
          ? free.map((e) => (
              <div
                key={e.id}
                draggable={canWrite}
                onDragStart={(ev) => ev.dataTransfer.setData('text/plain', e.id)}
                className="mb-1.5 cursor-grab rounded border border-[var(--c-line)] bg-surface p-2"
              >
                <b>{e.fullName}</b> <span className="text-muted">{e.code}</span>
              </div>
            ))
          : null}
        {!locked && !free.length ? (
          <div className="text-muted">Không còn ai rảnh trong biên chế mục tiêu.</div>
        ) : null}
      </div>
    </div>
  );
}
