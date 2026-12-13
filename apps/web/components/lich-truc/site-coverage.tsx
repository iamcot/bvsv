'use client';

import type { CoverageMap, ShiftT } from '@bvsv/shared';
import { dowLabel } from '@bvsv/shared';
import { useEffect, useMemo, useState } from 'react';
import { useApi } from '../../lib/use-api';

type Res = { items: { id: string; code: string; name: string }[]; total: number; coverage: CoverageMap };
const dm = (ymd: string) => `${ymd.slice(8)}/${ymd.slice(5, 7)}`;
const PAGE = 30;

/** Màu một vạch ca: chưa ai / thiếu / đủ / thừa so với định biên. */
function tone(need: number, have: number): string {
  if (need === 0 && have === 0) return 'bg-black/10';
  if (have === 0) return 'bg-red-600';
  if (have < need) return 'bg-amber-500';
  if (have === need) return 'bg-lime-600';
  return 'bg-blue-600';
}

/**
 * "Theo mục tiêu": bản đồ độ phủ định biên của nhiều mục tiêu × ngày. Mỗi ô có một vạch cho mỗi ca
 * (đã cộng dồn mọi vị trí gác). Bấm một ô hoặc tên mục tiêu để mở mục tiêu đó ở chế độ "Theo vị trí".
 */
export function SiteCoverage({
  days,
  today,
  shifts,
  onOpen,
}: {
  days: string[];
  today: string;
  shifts: ShiftT[];
  onOpen: (siteId: string, day: string) => void;
}) {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [page, setPage] = useState(1);
  const [gapsOnly, setGapsOnly] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      setDq(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);
  const from = days[0]!;
  const to = days[days.length - 1]!;
  const res = useApi<Res>(
    `/api/roster/coverage?from=${from}&to=${to}&page=${page}&pageSize=${PAGE}&q=${encodeURIComponent(dq)}`,
  );
  const cov = res.data?.coverage ?? {};

  // Chỉ vẽ các ca thật sự có trong định biên của trang đang xem, theo giờ bắt đầu.
  const used = useMemo(() => {
    const ids = new Set<string>();
    for (const s of Object.values(cov))
      for (const d of Object.values(s)) for (const k of Object.keys(d)) ids.add(k);
    return shifts.filter((s) => ids.has(s.id)).sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [cov, shifts]);

  const missingOf = (siteId: string) => {
    let m = 0;
    for (const d of days) {
      if (d < today) continue;
      for (const [need, have] of Object.values(cov[siteId]?.[d] ?? {})) if (have < need) m += need - have;
    }
    return m;
  };
  const items = (res.data?.items ?? []).filter((s) => !gapsOnly || missingOf(s.id) > 0);
  const total = res.data?.total ?? 0;

  return (
    <>
      <div className="glass mb-3 flex flex-wrap items-center gap-3 p-3 text-[13px]">
        <input
          className="input min-w-[240px]"
          placeholder="Tìm mục tiêu theo tên hoặc mã…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={gapsOnly} onChange={(e) => setGapsOnly(e.target.checked)} /> Chỉ mục
          tiêu đang thiếu người
        </label>
        <span className="ml-auto flex flex-wrap items-center gap-2 text-muted">
          <i className="inline-block h-2 w-4 rounded-sm bg-red-600" /> chưa có ai
          <i className="inline-block h-2 w-4 rounded-sm bg-amber-500" /> thiếu
          <i className="inline-block h-2 w-4 rounded-sm bg-lime-600" /> đủ định biên
          <i className="inline-block h-2 w-4 rounded-sm bg-blue-600" /> thừa
        </span>
      </div>
      {res.error ? <div className="glass mb-3 p-3 text-red-600">{res.error}</div> : null}
      <div className="glass overflow-auto" style={{ maxHeight: '70vh' }}>
        <table className="border-separate border-spacing-0 text-[12px]">
          <thead>
            <tr>
              <th className="th sticky left-0 top-0 z-30 min-w-[260px]">Mục tiêu</th>
              {days.map((d) => (
                <th
                  key={d}
                  className={`th sticky top-0 z-20 text-center ${d === today ? 'bg-amber-200 dark:bg-amber-900' : ''}`}
                  style={{ minWidth: days.length > 8 ? 40 : 96, padding: '6px 2px' }}
                >
                  {dowLabel(d)}
                  <br />
                  {days.length > 8 ? d.slice(8) : dm(d)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((s) => {
              const miss = missingOf(s.id);
              return (
                <tr key={s.id}>
                  <td className="td sticky left-0 z-10 bg-[var(--c-surface)]" style={{ padding: '6px 10px' }}>
                    <button
                      className="text-left"
                      onClick={() => onOpen(s.id, today >= from && today <= to ? today : from)}
                    >
                      <b className="underline decoration-dotted">{s.name}</b>
                      <div className="text-muted">
                        {s.code}
                        {miss ? <span className="ml-2 text-red-600">thiếu {miss} người</span> : null}
                      </div>
                    </button>
                  </td>
                  {days.map((d) => {
                    const c = cov[s.id]?.[d] ?? {};
                    return (
                      <td
                        key={d}
                        className={`cursor-pointer border-b border-r border-[var(--c-split)] hover:bg-brand-500/20 ${d < today ? 'opacity-50' : ''}`}
                        style={{ padding: 3 }}
                        title={used
                          .map((sh) => `${sh.name}: ${c[sh.id]?.[1] ?? 0}/${c[sh.id]?.[0] ?? 0}`)
                          .join(' · ')}
                        onClick={() => onOpen(s.id, d)}
                      >
                        {used.map((sh) => {
                          const [need, have] = c[sh.id] ?? [0, 0];
                          return <div key={sh.id} className={`mb-0.5 h-2 rounded-sm ${tone(need, have)}`} />;
                        })}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {!res.loading && !items.length ? (
              <tr>
                <td className="td text-muted" colSpan={days.length + 1}>
                  Không có mục tiêu phù hợp.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex items-center gap-3 text-[13px] text-muted">
        <span>
          {used.map((s) => s.name).join(' / ')} (các vạch từ trên xuống) · {total} mục tiêu
        </span>
        <span className="ml-auto flex items-center gap-2">
          <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Trước
          </button>
          Trang {page}/{Math.max(1, Math.ceil(total / PAGE))}
          <button className="btn" disabled={page * PAGE >= total} onClick={() => setPage(page + 1)}>
            Sau
          </button>
        </span>
      </div>
    </>
  );
}
