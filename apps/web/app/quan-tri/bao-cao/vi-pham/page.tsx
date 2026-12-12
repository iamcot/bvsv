'use client';

import Link from 'next/link';
import { useState } from 'react';
import { RangeBar } from '../../../../components/reports/range-bar';
import { EmptyRow, Kpi, PageHeader, Pill, StateNote } from '../../../../components/ui';
import { useWorkUnit } from '../../../../components/work-unit';
import { addDays, fmtDate, fmtHours, todayVN, validRange } from '../../../../lib/report';
import { useApi } from '../../../../lib/use-api';

type Item = {
  kind: string;
  workDate: string;
  siteId: string | null;
  siteName: string | null;
  employeeId: string | null;
  fullName: string | null;
  minutes?: number | null;
  detail?: string | null;
};
type Result = { summary: Record<string, number>; truncated?: boolean; items: Item[] };

const KIND: Record<string, [string, string]> = {
  late: ['Đi muộn', 'p-warn'],
  early: ['Về sớm', 'p-warn'],
  absent: ['Vắng / bỏ ca', 'p-bad'],
  missing_in: ['Thiếu chấm vào', 'p-bad'],
  missing_out: ['Thiếu chấm ra', 'p-bad'],
  post_gap: ['Thủng vị trí', 'p-bad'],
  missing_checkout: ['Thiếu chấm ra sau khóa', 'p-bad'],
  double_checkin: ['Chấm trùng', 'p-warn'],
  out_of_geofence: ['Ngoài bán kính', 'p-warn'],
  officer_manual_heavy: ['Cán bộ chấm tay nhiều', 'p-warn'],
  abandon_suspect: ['Nghi nghỉ ngang', 'p-bad'],
};

/** Vi phạm nghiệp vụ trong kỳ: đi muộn, về sớm, bỏ ca, thiếu chấm ra và các cảnh báo gian lận/bất thường. */
export default function ViolationsPage() {
  const [from, setFrom] = useState(() => addDays(todayVN(), -6));
  const [to, setTo] = useState(todayVN);
  const [kind, setKind] = useState('');
  const { scoped } = useWorkUnit();
  const res = useApi<Result>(
    validRange(from, to)
      ? scoped(`/api/reports/violations?from=${from}&to=${to}${kind ? `&kind=${kind}` : ''}`)
      : null,
  );
  const items = res.data?.items ?? [];
  const summary = res.data?.summary ?? {};

  return (
    <>
      <PageHeader
        scoped
        title="Báo cáo vi phạm nghiệp vụ"
        sub="Đi muộn, về sớm, bỏ ca, thiếu chấm ra và các cảnh báo bất thường trong kỳ. Xử lý cảnh báo đang mở ở Cảnh báo nghiệp vụ."
        actions={
          <Link className="btn" href="/quan-tri/canh-bao">
            Cảnh báo nghiệp vụ
          </Link>
        }
      />
      <RangeBar from={from} to={to} onChange={(a, b) => (setFrom(a), setTo(b))} />
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Đi muộn" value={summary.late ?? 0} />
        <Kpi label="Về sớm" value={summary.early ?? 0} />
        <Kpi label="Vắng / bỏ ca" value={summary.absent ?? 0} />
        <Kpi label="Thiếu chấm ra" value={summary.missing_out ?? 0} />
      </div>
      <label className="mb-3 block text-[13px]">
        Loại vi phạm
        <select className="input mt-1 w-auto" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Tất cả</option>
          {Object.entries(KIND).map(([k, [l]]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      {res.data?.truncated ? (
        <p className="mb-3 text-[13px] text-amber-800">
          Danh sách quá dài nên chỉ hiện một phần: thu hẹp khoảng ngày hoặc lọc loại vi phạm.
        </p>
      ) : null}
      <StateNote loading={res.loading && !res.data} error={res.error} />
      <div className="glass overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {['Ngày', 'Loại', 'Nhân viên', 'Mục tiêu', 'Chi tiết'].map((h) => (
                <th key={h} className="th">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((i, n) => {
              const k = KIND[i.kind] ?? [i.kind, 'p-idle'];
              return (
                <tr key={`${i.kind}-${i.employeeId}-${i.workDate}-${n}`} className="hover:bg-brand-500/5">
                  <td className="td font-mono whitespace-nowrap">{fmtDate(i.workDate)}</td>
                  <td className="td">
                    <Pill cls={k[1]}>{k[0]}</Pill>
                  </td>
                  <td className="td font-semibold">{i.fullName ?? '–'}</td>
                  <td className="td text-soft">{i.siteName ?? '–'}</td>
                  <td className="td text-soft">
                    {i.minutes ? fmtHours(i.minutes) : ''} {i.detail ?? ''}
                  </td>
                </tr>
              );
            })}
            {res.data && items.length === 0 ? (
              <EmptyRow colSpan={5} text="Không có vi phạm nào trong kỳ." />
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
