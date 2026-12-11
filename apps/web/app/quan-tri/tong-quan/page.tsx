'use client';

import { useWorkUnit } from '../../../components/work-unit';
import Link from 'next/link';
import { Kpi, PageHeader, StateNote } from '../../../components/ui';
import {
  ALERT_KIND,
  ALERT_STATUS,
  fmtDuration,
  minutesSince,
  useSiteNames,
  type AlertItem,
} from '../../../lib/alerts';
import { useAuth } from '../../../components/auth-provider';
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
  const { scoped } = useWorkUnit();
  const people = useApi<Page>(scoped('/api/people?pageSize=1'));
  const customers = useApi<Page>(scoped('/api/customers/list?pageSize=1'));
  const sites = useApi<Page>(scoped('/api/sites?pageSize=1'));
  const units = useApi<Unit[]>('/api/org-units');
  const { can } = useAuth();
  const alerts = useApi<{ items: AlertItem[]; total: number }>(
    can('alerts.read') ? scoped('/api/alerts?active=true&pageSize=5') : null,
  );
  const siteName = useSiteNames();
  const regions = (units.data ?? []).filter((u) => u.kind === 'region');
  const branchesOf = (id: string) => (units.data ?? []).filter((u) => u.parentId === id).length;
  const loading = people.loading || customers.loading || sites.loading || units.loading;

  return (
    <>
      <PageHeader
        scoped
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
        {can('alerts.read') ? (
          <div className="glass mb-4 p-4">
            <div className="mb-2 flex items-center">
              <h2 className="text-sm font-bold">Cảnh báo đang mở ({alerts.data?.total ?? 0})</h2>
              <Link href="/quan-tri/canh-bao" className="ml-auto text-xs underline">
                Xem tất cả
              </Link>
            </div>
            {(alerts.data?.items ?? []).map((a) => (
              <div
                key={a.id}
                className={`mb-2 flex flex-wrap items-center gap-2 rounded-[2px] border-l-[3px] p-2.5 text-[13px] ${a.status === 'open' ? 'border-red-600 bg-red-100/50' : 'border-amber-500 bg-amber-100/50'}`}
              >
                <b>{ALERT_KIND[a.kind] ?? a.kind}</b> {siteName(a.siteId)}
                <span className="ml-auto flex items-center gap-2 font-mono text-xs">
                  <span className={`pill ${ALERT_STATUS[a.status][1]}`}>{ALERT_STATUS[a.status][0]}</span>
                  {fmtDuration(minutesSince(a.openedAt))}
                </span>
              </div>
            ))}
            {alerts.data && alerts.data.items.length === 0 ? (
              <p className="text-[13px] text-muted">Không có cảnh báo nào đang mở.</p>
            ) : null}
          </div>
        ) : null}
        <div className="glass p-4">
          <h2 className="mb-3 text-sm font-bold">Theo miền</h2>
          <div className="grid gap-3 md:grid-cols-3">
            {regions.map((r) => (
              <Link
                key={r.id}
                href="/quan-tri/to-chuc"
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
