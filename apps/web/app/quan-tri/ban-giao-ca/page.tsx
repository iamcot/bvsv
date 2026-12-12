'use client';

import { useSearchParams } from 'next/navigation';
import { useBadgeTab, withCount } from '../../../components/badges';
import { useEffect, useState } from 'react';
import { RangeBar } from '../../../components/reports/range-bar';
import { EmptyRow, PageHeader, Pill, StateNote } from '../../../components/ui';
import { useWorkUnit } from '../../../components/work-unit';
import { HANDOVER_STATUS, type Handover } from '../../../lib/handover';
import { addDays, fmtDate, todayVN, validRange } from '../../../lib/report';
import { useApi } from '../../../lib/use-api';

type Shift = { id: string; name: string };

/** Biên bản bàn giao ca trực theo mục tiêu và ngày; theo dõi ca nhận đã xác nhận hay chưa. */
export default function HandoversPage() {
  const [from, setFrom] = useState(() => addDays(todayVN(), -6));
  const [to, setTo] = useState(todayVN);
  const qStatus = useSearchParams().get('status');
  const [status, setStatus] = useState(qStatus ?? '');
  useEffect(() => {
    if (qStatus) setStatus(qStatus);
  }, [qStatus]);
  const nDraft = useBadgeTab('draft');
  const { scoped } = useWorkUnit();
  const shifts = useApi<Shift[]>('/api/shift-templates');
  const res = useApi<{ items: Handover[] }>(
    validRange(from, to)
      ? scoped(`/api/handovers?pageSize=200&from=${from}&to=${to}${status ? `&status=${status}` : ''}`)
      : null,
  );
  const shiftName = (id: string) => shifts.data?.find((s) => s.id === id)?.name ?? '–';
  const items = res.data?.items ?? [];

  return (
    <>
      <PageHeader
        scoped
        title="Bàn giao ca trực"
        sub="Biên bản giao nhận giữa ca trước và ca sau: quân số, trang thiết bị, sự việc trong ca."
      />
      <RangeBar from={from} to={to} onChange={(a, b) => (setFrom(a), setTo(b))} />
      <div className="mb-3 flex gap-2">
        {(
          [
            ['', 'Tất cả'],
            ['draft', 'Chờ xác nhận'],
            ['confirmed', 'Đã xác nhận'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={`btn ${status === k ? 'btn-accent' : ''}`} onClick={() => setStatus(k)}>
            {k === 'draft' ? withCount(l, nDraft) : l}
          </button>
        ))}
      </div>
      <StateNote loading={res.loading && !res.data} error={res.error} />
      <div className="glass overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {['Ngày', 'Mục tiêu', 'Ca giao → nhận', 'Quân số', 'Thiết bị', 'Sự việc', 'Trạng thái'].map(
                (h) => (
                  <th key={h} className="th">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {items.map((h) => (
              <tr key={h.id} className="hover:bg-brand-500/5">
                <td className="td font-mono whitespace-nowrap">{fmtDate(h.workDate)}</td>
                <td className="td font-semibold">{h.siteName ?? h.siteId}</td>
                <td className="td whitespace-nowrap">
                  {shiftName(h.fromShiftTemplateId)} → {shiftName(h.toShiftTemplateId)}
                </td>
                <td className="td font-mono">
                  {h.headcountOut} → {h.headcountIn}
                </td>
                <td className="td text-soft">{h.equipmentNote ?? ''}</td>
                <td className="td text-soft">{h.incidentNote ?? ''}</td>
                <td className="td">
                  <Pill cls={HANDOVER_STATUS[h.status][1]}>{HANDOVER_STATUS[h.status][0]}</Pill>
                </td>
              </tr>
            ))}
            {res.data && items.length === 0 ? <EmptyRow colSpan={7} /> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
