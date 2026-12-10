'use client';

import Link from 'next/link';
import { Kpi, PageHeader, StateNote } from '../../../components/ui';
import { useApi } from '../../../lib/use-api';

type Page = { total: number };
type Unit = {
  id: string;
  parentId: string | null;
  kind: 'company' | 'region' | 'branch';
  code: string;
  name: string;
};

export default function OverviewPage() {
  const people = useApi<Page>('/api/people?pageSize=1');
  const customers = useApi<Page>('/api/customers/list?pageSize=1');
  const sites = useApi<Page>('/api/sites?pageSize=1');
  const units = useApi<Unit[]>('/api/org-units');
  const regions = (units.data ?? []).filter((u) => u.kind === 'region');
  const branchesOf = (id: string) => (units.data ?? []).filter((u) => u.parentId === id).length;
  const loading = people.loading || customers.loading || sites.loading || units.loading;

  return (
    <>
      <PageHeader
        title="Tổng quan"
        sub="Số liệu theo phạm vi quyền của bạn. Bảng trực ca và cảnh báo thời gian thực sẽ có ở giai đoạn P4."
      />
      <StateNote loading={loading} error={people.error || customers.error || sites.error || units.error}>
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Nhân sự" value={people.data?.total ?? 0} />
          <Kpi label="Khách hàng" value={customers.data?.total ?? 0} />
          <Kpi label="Mục tiêu" value={sites.data?.total ?? 0} />
          <Kpi
            label="Miền / chi nhánh"
            value={`${regions.length} / ${regions.reduce((n, r) => n + branchesOf(r.id), 0)}`}
          />
        </div>
        <div className="glass p-4">
          <h2 className="mb-3 text-sm font-bold">Theo miền</h2>
          <div className="grid gap-3 md:grid-cols-3">
            {regions.map((r) => (
              <Link
                key={r.id}
                href="/to-chuc"
                className="rounded-md border border-[var(--c-line)] bg-surface/60 p-3 hover:bg-surface"
              >
                <div className="hud">{r.code}</div>
                <div className="mt-1 font-semibold">{r.name}</div>
                <div className="mt-2 font-mono text-[13px]">{branchesOf(r.id)} chi nhánh</div>
              </Link>
            ))}
            {regions.length === 0 ? (
              <p className="text-[13px] text-muted">Chưa có miền nào trong phạm vi của bạn.</p>
            ) : null}
          </div>
        </div>
      </StateNote>
    </>
  );
}
