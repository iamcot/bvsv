'use client';

import { useState, type ReactNode } from 'react';
import { EmptyRow, PageHeader, Pager, StateNote, TableCard } from '../ui';
import { useWorkUnit } from '../work-unit';
import { useApi } from '../../lib/use-api';

export type PersonRow = {
  id: string;
  code: string;
  name: string;
  cccdLast4: string;
  phone: string | null;
  title: string | null;
  kind: 'official' | 'probation' | 'seasonal';
  status: string;
  onboardingNote?: string | null;
  unit: { code: string; name: string };
};
const KIND = { official: 'Chính thức', probation: 'Thử việc', seasonal: 'Thời vụ' } as const;
const PAGE_SIZE = 20;

/** Danh sách nhân sự theo một trạng thái (chờ duyệt, dự phòng…), kèm cột thao tác do trang truyền vào. */
export function StatusList({
  title,
  sub,
  status,
  actions,
  rowActions,
  refreshKey = 0,
  empty,
}: {
  title: string;
  sub: string;
  status: 'pending' | 'standby' | 'rejected';
  actions?: ReactNode;
  rowActions: (p: PersonRow, reload: () => void) => ReactNode;
  refreshKey?: number;
  empty?: string;
}) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { scoped } = useWorkUnit();
  const qs = new URLSearchParams({ status, page: String(page), pageSize: String(PAGE_SIZE) });
  if (q.trim()) qs.set('q', q.trim());
  const res = useApi<{ total: number; items: PersonRow[] }>(
    scoped(`/api/people?${qs}`) + (refreshKey ? `&_=${refreshKey}` : ''),
  );
  const items = res.data?.items ?? [];
  const pages = Math.max(1, Math.ceil((res.data?.total ?? 0) / PAGE_SIZE));
  return (
    <>
      <PageHeader scoped title={title} sub={sub} actions={actions} />
      <StateNote loading={res.loading && !res.data} error={res.error} />
      <TableCard title={title} count={res.data?.total} search={q} onSearch={(v) => (setQ(v), setPage(1))}>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {['Họ tên', 'Mã NV (CCCD)', 'SĐT', 'Chức danh', 'Chi nhánh', 'Loại', 'Ghi chú', ''].map(
                  (h) => (
                    <th key={h} className="th">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td className="td font-semibold">{p.name}</td>
                  <td className="td text-xs">••••••••{p.cccdLast4}</td>
                  <td className="td text-xs">{p.phone ?? '–'}</td>
                  <td className="td">{p.title ?? '–'}</td>
                  <td className="td">{p.unit.name}</td>
                  <td className="td">{KIND[p.kind]}</td>
                  <td className="td text-soft">{p.onboardingNote ?? ''}</td>
                  <td className="td whitespace-nowrap">{rowActions(p, res.reload)}</td>
                </tr>
              ))}
              {res.data && items.length === 0 ? <EmptyRow colSpan={8} text={empty} /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={Math.min(page, pages)} pages={pages} onChange={setPage} />
      </TableCard>
    </>
  );
}
