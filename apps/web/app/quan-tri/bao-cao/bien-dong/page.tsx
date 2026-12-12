'use client';

import { useState } from 'react';
import { RangeBar } from '../../../../components/reports/range-bar';
import { EmptyRow, Kpi, PageHeader, Pill, StateNote } from '../../../../components/ui';
import { useWorkUnit } from '../../../../components/work-unit';
import { addDays, fmtDate, todayVN, validRange } from '../../../../lib/report';
import { useApi } from '../../../../lib/use-api';

type Item = {
  type: 'hire' | 'leave' | 'transfer';
  employeeId: string;
  fullName: string;
  date: string;
  reason?: string | null;
  fromUnit?: string | null;
  toUnit?: string | null;
};
type Result = {
  summary: { hired: number; left: number; transferred: number; byReason: Record<string, number> };
  items: Item[];
};
const TYPE = {
  hire: ['Tuyển mới', 'p-ok'],
  leave: ['Nghỉ việc', 'p-bad'],
  transfer: ['Điều chuyển', 'p-warn'],
} as const;
const REASON: Record<string, string> = {
  resigned: 'Tự nghỉ việc',
  terminated: 'Chấm dứt hợp đồng',
  contract_end: 'Hết hạn hợp đồng',
  seasonal_end: 'Hết thời vụ',
  abandoned: 'Nghỉ ngang',
  retired: 'Nghỉ hưu',
  other: 'Khác',
};

/** Biến động nhân sự trong kỳ: tuyển mới, nghỉ việc (theo lý do), điều chuyển đơn vị. */
export default function WorkforceChangesPage() {
  const [from, setFrom] = useState(() => addDays(todayVN(), -29));
  const [to, setTo] = useState(todayVN);
  const [type, setType] = useState<'' | Item['type']>('');
  const { scoped } = useWorkUnit();
  const res = useApi<Result>(
    validRange(from, to) ? scoped(`/api/reports/workforce-changes?from=${from}&to=${to}`) : null,
  );
  const s = res.data?.summary;
  const items = (res.data?.items ?? []).filter((i) => !type || i.type === type);

  return (
    <>
      <PageHeader
        scoped
        title="Báo cáo biến động nhân sự"
        sub="Tuyển mới, nghỉ việc và điều chuyển đơn vị trong kỳ."
      />
      <RangeBar from={from} to={to} onChange={(a, b) => (setFrom(a), setTo(b))} />
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label="Tuyển mới" value={s?.hired ?? 0} />
        <Kpi label="Nghỉ việc" value={s?.left ?? 0} />
        <Kpi label="Điều chuyển" value={s?.transferred ?? 0} />
      </div>
      {s && Object.keys(s.byReason).length ? (
        <p className="mb-3 text-[13px] text-muted">
          Nghỉ việc theo lý do:{' '}
          {Object.entries(s.byReason)
            .map(([k, v]) => `${REASON[k] ?? k}: ${v}`)
            .join(' · ')}
        </p>
      ) : null}
      <div className="mb-3 flex gap-2">
        {(
          [
            ['', 'Tất cả'],
            ['hire', 'Tuyển mới'],
            ['leave', 'Nghỉ việc'],
            ['transfer', 'Điều chuyển'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={`btn ${type === k ? 'btn-accent' : ''}`} onClick={() => setType(k)}>
            {l}
          </button>
        ))}
      </div>
      <StateNote loading={res.loading && !res.data} error={res.error} />
      <div className="glass overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {['Ngày', 'Loại', 'Nhân viên', 'Chi tiết'].map((h) => (
                <th key={h} className="th">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((i, n) => (
              <tr key={`${i.employeeId}-${i.type}-${i.date}-${n}`} className="hover:bg-brand-500/5">
                <td className="td font-mono whitespace-nowrap">{fmtDate(i.date)}</td>
                <td className="td">
                  <Pill cls={TYPE[i.type][1]}>{TYPE[i.type][0]}</Pill>
                </td>
                <td className="td font-semibold">{i.fullName}</td>
                <td className="td text-soft">
                  {i.type === 'leave' ? (i.reason ? (REASON[i.reason] ?? i.reason) : '') : null}
                  {i.type === 'transfer' ? `${i.fromUnit ?? '–'} → ${i.toUnit ?? '–'}` : null}
                  {i.type === 'hire' ? (i.toUnit ?? '') : null}
                </td>
              </tr>
            ))}
            {res.data && items.length === 0 ? <EmptyRow colSpan={4} /> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
