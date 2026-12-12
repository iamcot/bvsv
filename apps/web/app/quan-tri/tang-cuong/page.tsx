'use client';

import { useState } from 'react';
import { RangeBar } from '../../../components/reports/range-bar';
import { EmptyRow, Kpi, KpiRow, PageHeader, Pill, StateNote, TableCard } from '../../../components/ui';
import { useWorkUnit } from '../../../components/work-unit';
import { addDays, fmtDate, todayVN, validRange } from '../../../lib/report';
import { useApi } from '../../../lib/use-api';

type Item = {
  id: string;
  employeeId: string;
  fullName: string;
  fromSiteName: string | null;
  toSiteName: string;
  workDate: string | null;
  status: 'draft' | 'active' | 'cancelled';
  reason: string | null;
};
type Result = {
  byToSite: { siteId: string; siteName: string; people: number; orders: number }[];
  items: Item[];
};
const ST = {
  draft: ['Chờ xác nhận', 'p-warn'],
  active: ['Hiệu lực', 'p-ok'],
  cancelled: ['Đã hủy', 'p-idle'],
} as const;

/** Nhân sự tăng cường: ai được điều hỗ trợ mục tiêu nào trong kỳ, tổng hợp theo mục tiêu nhận. */
export default function ReinforcementsPage() {
  const [from, setFrom] = useState(() => addDays(todayVN(), -6));
  const [to, setTo] = useState(todayVN);
  const { scoped } = useWorkUnit();
  const ok = validRange(from, to);
  const res = useApi<Result>(ok ? scoped(`/api/reports/reinforcements?from=${from}&to=${to}`) : null);
  const items = res.data?.items ?? [];
  const bySite = res.data?.byToSite ?? [];

  return (
    <>
      <PageHeader
        scoped
        title="Nhân sự tăng cường"
        sub="Nhân sự được điều động hỗ trợ giữa các mục tiêu trong kỳ. Tạo lệnh ở Điều động nhân sự."
      />
      <RangeBar from={from} to={to} onChange={(a, b) => (setFrom(a), setTo(b))} />
      <KpiRow cols={3}>
        <Kpi label="Lượt điều động" value={items.length} />
        <Kpi label="Người được hỗ trợ" value={new Set(items.map((d) => d.employeeId)).size} />
        <Kpi label="Mục tiêu nhận" value={bySite.length} />
      </KpiRow>
      <StateNote loading={res.loading && !res.data} error={res.error} />
      <div className="grid items-start gap-4 xl:grid-cols-[360px_1fr]">
        <TableCard title="Theo mục tiêu nhận" count={bySite.length}>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="th">Mục tiêu nhận</th>
                  <th className="th">Người</th>
                  <th className="th">Lượt</th>
                </tr>
              </thead>
              <tbody>
                {bySite.map((s) => (
                  <tr key={s.siteId}>
                    <td className="td font-semibold">{s.siteName}</td>
                    <td className="td">{s.people}</td>
                    <td className="td">{s.orders}</td>
                  </tr>
                ))}
                {res.data && bySite.length === 0 ? <EmptyRow colSpan={3} /> : null}
              </tbody>
            </table>
          </div>
        </TableCard>
        <TableCard title="Lượt điều động" count={items.length}>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  {['Ngày', 'Nhân viên', 'Từ mục tiêu', 'Tới mục tiêu', 'Lý do', 'Trạng thái'].map((h) => (
                    <th key={h} className="th">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((d) => (
                  <tr key={d.id} className="hover:bg-brand-500/5">
                    <td className="td whitespace-nowrap">{d.workDate ? fmtDate(d.workDate) : '–'}</td>
                    <td className="td font-semibold">{d.fullName}</td>
                    <td className="td text-soft">{d.fromSiteName ?? '–'}</td>
                    <td className="td">{d.toSiteName}</td>
                    <td className="td text-soft">{d.reason ?? ''}</td>
                    <td className="td">
                      <Pill cls={ST[d.status][1]}>{ST[d.status][0]}</Pill>
                    </td>
                  </tr>
                ))}
                {res.data && items.length === 0 ? <EmptyRow colSpan={6} /> : null}
              </tbody>
            </table>
          </div>
        </TableCard>
      </div>
    </>
  );
}
