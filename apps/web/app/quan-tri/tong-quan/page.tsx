'use client';

import { useWorkUnit } from '../../../components/work-unit';
import Link from 'next/link';
import { Card, Empty, Tag, Typography } from 'antd';
import { CountBadge, Kpi, KpiRow, PageHeader, StateNote } from '../../../components/ui';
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
        <KpiRow cols={4}>
          <Kpi label="Nhân sự" value={people.data?.total ?? 0} />
          <Kpi label="Khách hàng" value={customers.data?.total ?? 0} />
          <Kpi label="Mục tiêu" value={sites.data?.total ?? 0} />
          <Kpi
            label="Miền / chi nhánh"
            value={`${regions.length} / ${regions.reduce((n, r) => n + branchesOf(r.id), 0)}`}
          />
        </KpiRow>
        {can('alerts.read') ? (
          <Card
            className="mb-4"
            title={
              <span className="flex items-center gap-2">
                Cảnh báo đang mở <CountBadge n={alerts.data?.total ?? 0} />
              </span>
            }
            extra={<Link href="/quan-tri/canh-bao">Xem tất cả</Link>}
            styles={{ body: { padding: 0 } }}
          >
            {(alerts.data?.items ?? []).map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center gap-2 border-b border-[var(--c-split)] px-6 py-3 last:border-b-0"
              >
                <Tag color={a.status === 'open' ? 'error' : 'warning'} style={{ marginInlineEnd: 0 }}>
                  {ALERT_STATUS[a.status][0]}
                </Tag>
                <Typography.Text strong>{ALERT_KIND[a.kind] ?? a.kind}</Typography.Text>
                <Typography.Text>{siteName(a.siteId, a.siteName)}</Typography.Text>
                <Typography.Text type="secondary" className="ml-auto">
                  {fmtDuration(minutesSince(a.openedAt))}
                </Typography.Text>
              </div>
            ))}
            {alerts.data && alerts.data.items.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có cảnh báo nào đang mở." />
            ) : null}
          </Card>
        ) : null}
        <Card title="Theo miền">
          <div className="grid gap-4 md:grid-cols-3">
            {regions.map((r) => (
              <Link key={r.id} href="/quan-tri/to-chuc">
                <Card hoverable size="small">
                  <Typography.Text type="secondary">{r.code}</Typography.Text>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>{r.name}</div>
                  <Typography.Text type="secondary">{branchesOf(r.id)} chi nhánh</Typography.Text>
                </Card>
              </Link>
            ))}
          </div>
          {regions.length === 0 ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Chưa có miền nào trong phạm vi của bạn."
            />
          ) : null}
        </Card>
      </StateNote>
    </>
  );
}
