'use client';

import { useMemo, useState } from 'react';
import { EmptyRow, Kpi, PageHeader, Pill, StateNote } from '../ui';
import { useWorkUnit } from '../work-unit';
import { fmtDate, todayVN } from '../../lib/report';
import { useApi } from '../../lib/use-api';

type Row = {
  siteId: string;
  siteName: string;
  customerName: string;
  shift: { id: string; name: string };
  postId: string | null;
  postName: string;
  required: number | null;
  rostered: number;
  checkedIn: number;
  shortage: number;
  surplus: number;
};
type Result = { date: string; rows: Row[] };

/** Quân số theo ngày: định biên so với số người đã xếp ca và đã chấm vào; làm nổi bật mục tiêu thiếu hoặc thừa. */
export function StaffingView({ title, sub }: { title: string; sub: string }) {
  const [date, setDate] = useState(todayVN);
  const [filter, setFilter] = useState<'all' | 'short' | 'over'>('all');
  const { scoped } = useWorkUnit();
  const res = useApi<Result>(scoped(`/api/reports/staffing?date=${date}`));
  const rows = res.data?.rows ?? [];

  const totals = useMemo(
    () => ({
      required: rows.reduce((n, r) => n + (r.required ?? 0), 0),
      rostered: rows.reduce((n, r) => n + r.rostered, 0),
      checkedIn: rows.reduce((n, r) => n + r.checkedIn, 0),
      shortage: rows.reduce((n, r) => n + r.shortage, 0),
      surplus: rows.reduce((n, r) => n + r.surplus, 0),
    }),
    [rows],
  );
  const shown = rows.filter((r) =>
    filter === 'short' ? r.shortage > 0 : filter === 'over' ? r.surplus > 0 : true,
  );

  return (
    <>
      <PageHeader scoped title={title} sub={sub} />
      <div className="glass mb-3 flex flex-wrap items-end gap-3 p-3">
        <label className="text-[13px]">
          Ngày
          <input type="date" className="input mt-1" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {(
          [
            ['all', 'Tất cả'],
            ['short', 'Chỉ thiếu'],
            ['over', 'Chỉ thừa'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={`btn ${filter === k ? 'btn-accent' : ''}`}>
            {l}
          </button>
        ))}
      </div>
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Định biên" value={totals.required} />
        <Kpi label="Đã xếp ca" value={totals.rostered} />
        <Kpi label="Đã chấm vào" value={totals.checkedIn} />
        <Kpi label="Thiếu" value={totals.shortage} />
        <Kpi label="Thừa" value={totals.surplus} />
      </div>
      <StateNote loading={res.loading && !res.data} error={res.error} />
      <div className="glass overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {[
                'Khách hàng',
                'Mục tiêu',
                'Vị trí',
                'Ca',
                'Định biên',
                'Đã xếp',
                'Đã chấm vào',
                'Chênh lệch',
              ].map((h) => (
                <th key={h} className="th">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={`${r.siteId}-${r.postId}-${r.shift.id}`} className="hover:bg-brand-500/5">
                <td className="td text-soft">{r.customerName}</td>
                <td className="td font-semibold">{r.siteName}</td>
                <td className="td">{r.postName}</td>
                <td className="td">{r.shift.name}</td>
                <td className="td font-mono">{r.required ?? '–'}</td>
                <td className="td font-mono">{r.rostered}</td>
                <td className="td font-mono">{r.checkedIn}</td>
                <td className="td">
                  {r.shortage > 0 ? <Pill cls="p-bad">Thiếu {r.shortage}</Pill> : null}
                  {r.surplus > 0 ? <Pill cls="p-warn">Thừa {r.surplus}</Pill> : null}
                  {r.shortage === 0 && r.surplus === 0 ? <Pill cls="p-ok">Đủ</Pill> : null}
                </td>
              </tr>
            ))}
            {res.data && shown.length === 0 ? (
              <EmptyRow colSpan={8} text={`Không có dòng nào cho ngày ${fmtDate(date)}.`} />
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
