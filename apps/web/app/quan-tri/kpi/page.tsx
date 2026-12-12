'use client';

import { useState } from 'react';
import { RangeBar } from '../../../components/reports/range-bar';
import { EmptyRow, Kpi, KpiRow, PageHeader, StateNote } from '../../../components/ui';
import { useWorkUnit } from '../../../components/work-unit';
import { monthRange, todayVN, validRange } from '../../../lib/report';
import { useApi } from '../../../lib/use-api';

type Branch = {
  id: string;
  code: string;
  name: string;
  sites: number;
  staffingRate: number | null;
  required: number;
  filled: number;
  onTimeRate: number | null;
  attended: number;
  late: number;
  incidents: number | null;
  complaints: number | null;
};
type Finance = {
  branches: Record<string, { revenue: number; cost: number; profit: number; margin: number | null }>;
  totals: { revenue: number; cost: number; profit: number; margin: number | null };
};
type Result = {
  /** Có khi người xem có quyền xem lương/chi phí (payroll.read). */
  finance?: Finance | null;
  totals: {
    staffingRate: number | null;
    onTimeRate: number | null;
    incidents: number | null;
    complaints: number | null;
  };
  hasIncidentData: boolean;
  hasComplaintData: boolean;
  branches: Branch[];
};

const NO_DATA = 'Chưa có dữ liệu';
const pct = (r: number | null) => (r === null ? NO_DATA : `${(r * 100).toFixed(1)}%`);
const money = (n: number) => `${Math.round(n).toLocaleString('vi-VN')} đ`;
const count = (n: number | null) => (n === null ? NO_DATA : String(n));

/** KPI theo chi nhánh: đủ quân số, đúng giờ, sự cố, khiếu nại. Mục chưa có nguồn dữ liệu hiện "Chưa có dữ liệu". */
export default function KpiPage() {
  const [[from0, to0]] = useState(() => monthRange(todayVN().slice(0, 7)));
  const [from, setFrom] = useState(from0);
  const [to, setTo] = useState(to0);
  const { scoped } = useWorkUnit();
  const res = useApi<Result>(validRange(from, to) ? scoped(`/api/reports/kpi?from=${from}&to=${to}`) : null);
  const d = res.data;

  return (
    <>
      <PageHeader
        scoped
        title="KPI chi nhánh"
        sub="Tỷ lệ đủ quân số, tỷ lệ đúng giờ, số sự cố và số khiếu nại theo từng chi nhánh trong kỳ."
      />
      <RangeBar from={from} to={to} onChange={(a, b) => (setFrom(a), setTo(b))} />
      <KpiRow cols={4}>
        <Kpi label="Đủ quân số" value={pct(d?.totals.staffingRate ?? null)} />
        <Kpi label="Đúng giờ" value={pct(d?.totals.onTimeRate ?? null)} />
        <Kpi label="Sự cố" value={count(d?.totals.incidents ?? null)} />
        <Kpi label="Khiếu nại" value={count(d?.totals.complaints ?? null)} />
      </KpiRow>
      {d?.finance ? (
        <KpiRow cols={3}>
          <Kpi label="Doanh thu nghiệm thu" value={money(d.finance.totals.revenue)} />
          <Kpi label="Chi phí" value={money(d.finance.totals.cost)} />
          <Kpi label="Biên lợi nhuận" value={pct(d.finance.totals.margin)} />
        </KpiRow>
      ) : null}
      <StateNote loading={res.loading && !d} error={res.error} />
      <div className="glass overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {[
                'Chi nhánh',
                'Mục tiêu',
                'Đủ quân số',
                'Đúng giờ',
                'Sự cố',
                'Khiếu nại',
                ...(d?.finance ? ['Doanh thu', 'Biên lợi nhuận'] : []),
              ].map((h) => (
                <th key={h} className="th">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(d?.branches ?? []).map((b) => (
              <tr key={b.id} className="hover:bg-brand-500/5">
                <td className="td font-semibold">{b.name}</td>
                <td className="td">{b.sites}</td>
                <td className="td">
                  {pct(b.staffingRate)}
                  {b.required ? (
                    <span className="text-soft">
                      {' '}
                      ({b.filled}/{b.required} suất)
                    </span>
                  ) : null}
                </td>
                <td className="td">
                  {pct(b.onTimeRate)}
                  {b.attended ? (
                    <span className="text-soft">
                      {' '}
                      ({b.late} muộn/{b.attended})
                    </span>
                  ) : null}
                </td>
                <td className={`td ${b.incidents === null ? 'text-soft' : ''}`}>{count(b.incidents)}</td>
                <td className={`td ${b.complaints === null ? 'text-soft' : ''}`}>{count(b.complaints)}</td>
                {d?.finance ? (
                  <>
                    <td className="td">{money(d.finance.branches[b.id]?.revenue ?? 0)}</td>
                    <td className="td">{pct(d.finance.branches[b.id]?.margin ?? null)}</td>
                  </>
                ) : null}
              </tr>
            ))}
            {d && d.branches.length === 0 ? (
              <EmptyRow colSpan={d?.finance ? 8 : 6} text="Không có chi nhánh trong phạm vi." />
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
