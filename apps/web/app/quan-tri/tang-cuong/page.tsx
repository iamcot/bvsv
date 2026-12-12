'use client';

import { useMemo, useState } from 'react';
import { RangeBar } from '../../../components/reports/range-bar';
import { EmptyRow, Kpi, PageHeader, Pill, StateNote } from '../../../components/ui';
import { useWorkUnit } from '../../../components/work-unit';
import { addDays, fmtDate, todayVN, validRange } from '../../../lib/report';
import { useApi } from '../../../lib/use-api';

type Dispatch = {
  id: string;
  employee: { id: string; fullName: string };
  fromSite: { name: string } | null;
  toSite: { name: string };
  workDate: string | null;
  status: 'draft' | 'active' | 'cancelled';
  reason: string | null;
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
  const [showCancelled, setShowCancelled] = useState(false);
  const { scoped } = useWorkUnit();
  const ok = validRange(from, to);
  const res = useApi<{ items: Dispatch[]; total: number }>(
    ok ? scoped(`/api/dispatches?pageSize=200&from=${from}&to=${to}`) : null,
  );
  const items = useMemo(
    () =>
      (res.data?.items ?? [])
        .filter((d) => d.workDate && d.workDate >= from && d.workDate <= to)
        .filter((d) => showCancelled || d.status !== 'cancelled')
        .sort((a, b) => (b.workDate ?? '').localeCompare(a.workDate ?? '')),
    [res.data, from, to, showCancelled],
  );
  const bySite = useMemo(() => {
    const m = new Map<string, { people: Set<string>; orders: number }>();
    for (const d of items) {
      const e = m.get(d.toSite.name) ?? { people: new Set<string>(), orders: 0 };
      e.people.add(d.employee.id);
      e.orders += 1;
      m.set(d.toSite.name, e);
    }
    return [...m.entries()]
      .map(([name, v]) => ({ name, people: v.people.size, orders: v.orders }))
      .sort((a, b) => b.orders - a.orders);
  }, [items]);

  return (
    <>
      <PageHeader
        scoped
        title="Nhân sự tăng cường"
        sub="Nhân sự được điều động hỗ trợ giữa các mục tiêu trong kỳ. Tạo lệnh ở Điều động nhân sự."
      />
      <RangeBar from={from} to={to} onChange={(a, b) => (setFrom(a), setTo(b))} />
      <label className="mb-3 flex items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          className="accent-brand-600"
          checked={showCancelled}
          onChange={(e) => setShowCancelled(e.target.checked)}
        />
        Hiện cả lệnh đã hủy
      </label>
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label="Lượt điều động" value={items.length} />
        <Kpi label="Người được hỗ trợ" value={new Set(items.map((d) => d.employee.id)).size} />
        <Kpi label="Mục tiêu nhận" value={bySite.length} />
      </div>
      <StateNote loading={res.loading && !res.data} error={res.error} />
      <div className="grid gap-3 xl:grid-cols-[360px_1fr]">
        <div className="glass overflow-x-auto">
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
                <tr key={s.name}>
                  <td className="td font-semibold">{s.name}</td>
                  <td className="td font-mono">{s.people}</td>
                  <td className="td font-mono">{s.orders}</td>
                </tr>
              ))}
              {res.data && bySite.length === 0 ? <EmptyRow colSpan={3} /> : null}
            </tbody>
          </table>
        </div>
        <div className="glass overflow-x-auto">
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
                  <td className="td font-mono whitespace-nowrap">{d.workDate ? fmtDate(d.workDate) : '–'}</td>
                  <td className="td font-semibold">{d.employee.fullName}</td>
                  <td className="td text-soft">{d.fromSite?.name ?? '–'}</td>
                  <td className="td">{d.toSite.name}</td>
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
      </div>
    </>
  );
}
