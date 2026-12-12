'use client';

import { ReloadOutlined } from '@ant-design/icons';
import { Button, Table, Tag, Typography, type TableColumnsType } from 'antd';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { DateInput, Seg } from '../antd-inputs';
import { Kpi, KpiRow, PageHeader, StateNote, TableCard as DataTableCard } from '../ui';
import { useWorkUnit } from '../work-unit';
import { fmtDate, todayVN } from '../../lib/report';
import { useApi } from '../../lib/use-api';

type Row = {
  siteId: string;
  siteName: string;
  customerName: string;
  shift: { id: string; name: string };
  posts: { name: string; required: number }[];
  hasRequirement: boolean;
  required: number | null;
  rostered: number;
  checkedIn: number;
  shortage: number;
  surplus: number;
};
type Result = { date: string; rows: Row[] };

/** Quân số theo ngày: định biên so với số người đã xếp ca và đã chấm vào; làm nổi bật mục tiêu thiếu hoặc thừa. */
export function StaffingView({ title, sub }: { title: string; sub: string }) {
  const [date, setDate] = useState(todayVN);
  // ?view=thieu-thua (mục menu "Quản lý thiếu, thừa") mở sẵn bộ lọc thiếu/thừa.
  const view = useSearchParams().get('view');
  const [filter, setFilter] = useState<'all' | 'short' | 'over' | 'diff'>(
    view === 'thieu-thua' ? 'diff' : 'all',
  );
  useEffect(() => setFilter(view === 'thieu-thua' ? 'diff' : 'all'), [view]);
  const [search, setSearch] = useState('');
  const { scoped } = useWorkUnit();
  const res = useApi<Result>(scoped(`/api/reports/staffing?date=${date}`));
  const rows = res.data?.rows ?? [];

  const totals = useMemo(
    () => ({
      required: rows.reduce((n, r) => n + (r.required ?? 0), 0),
      rostered: rows.reduce((n, r) => n + r.rostered, 0),
      checkedIn: rows.reduce((n, r) => n + r.checkedIn, 0),
      shortage: rows.reduce((n, r) => n + r.shortage, 0),
      surplus: rows.reduce((n, r) => n + r.surplus, 0),
    }),
    [rows],
  );
  const shown = rows.filter((r) =>
    filter === 'short'
      ? r.shortage > 0
      : filter === 'over'
        ? r.surplus > 0
        : filter === 'diff'
          ? r.shortage > 0 || r.surplus > 0
          : true,
  );

  const columns: TableColumnsType<Row> = [
    {
      key: 'c',
      title: 'Khách hàng',
      dataIndex: 'customerName',
      render: (v: string) => <Typography.Text type="secondary">{v}</Typography.Text>,
    },
    {
      key: 's',
      title: 'Mục tiêu',
      dataIndex: 'siteName',
      render: (v: string) => <Typography.Text strong>{v}</Typography.Text>,
    },
    {
      key: 'p',
      title: 'Vị trí định biên',
      render: (_, r) =>
        r.posts.length ? (
          <Typography.Text type="secondary">
            {r.posts.map((p) => `${p.name} (${p.required})`).join(', ')}
          </Typography.Text>
        ) : (
          '–'
        ),
    },
    { key: 'sh', fixed: 'right', width: 110, title: 'Ca', render: (_, r) => r.shift.name },
    {
      key: 'rq',
      fixed: 'right',
      width: 100,
      title: 'Định biên',
      align: 'right',
      render: (_, r) => r.required ?? '–',
      sorter: (a, b) => (a.required ?? 0) - (b.required ?? 0),
    },
    {
      key: 'ro',
      fixed: 'right',
      width: 90,
      title: 'Đã xếp',
      align: 'right',
      dataIndex: 'rostered',
      sorter: (a, b) => a.rostered - b.rostered,
    },
    {
      key: 'ci',
      fixed: 'right',
      width: 120,
      title: 'Đã chấm vào',
      align: 'right',
      dataIndex: 'checkedIn',
      sorter: (a, b) => a.checkedIn - b.checkedIn,
    },
    {
      key: 'd',
      fixed: 'right',
      width: 120,
      title: 'Chênh lệch',
      sorter: (a, b) => a.surplus - a.shortage - (b.surplus - b.shortage),
      render: (_, r) =>
        !r.hasRequirement ? (
          <Tag>Chưa có định biên</Tag>
        ) : r.shortage > 0 ? (
          <Tag color="error">Thiếu {r.shortage}</Tag>
        ) : r.surplus > 0 ? (
          <Tag color="warning">Thừa {r.surplus}</Tag>
        ) : (
          <Tag color="success">Đủ</Tag>
        ),
    },
  ];
  const q = search.trim().toLowerCase();
  const visible = q
    ? shown.filter((r) =>
        `${r.customerName} ${r.siteName} ${r.posts.map((p) => p.name).join(' ')}`.toLowerCase().includes(q),
      )
    : shown;

  return (
    <>
      <PageHeader scoped title={title} sub={sub} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Seg
          value={filter}
          onChange={setFilter}
          options={[
            ['all', 'Tất cả'],
            ['diff', 'Thiếu hoặc thừa'],
            ['short', 'Chỉ thiếu'],
            ['over', 'Chỉ thừa'],
          ]}
        />
        <div className="ml-auto flex items-center gap-2">
          <Button icon={<ReloadOutlined />} shape="circle" aria-label="Tải lại" onClick={res.reload} />
          <DateInput value={date} onChange={(v) => v && setDate(v)} />
        </div>
      </div>
      <KpiRow cols={5}>
        <Kpi label="Định biên" value={totals.required} />
        <Kpi label="Đã xếp ca" value={totals.rostered} />
        <Kpi label="Đã chấm vào" value={totals.checkedIn} />
        <Kpi label="Thiếu" value={totals.shortage} tone={totals.shortage ? 'bad' : undefined} />
        <Kpi label="Thừa" value={totals.surplus} tone={totals.surplus ? 'warn' : undefined} />
      </KpiRow>
      <StateNote loading={false} error={res.error} />
      <DataTableCard
        title="Mục tiêu theo ca"
        count={visible.length}
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Tìm mục tiêu, khách hàng…"
      >
        <Table<Row>
          columns={columns}
          dataSource={visible}
          rowKey={(r) => `${r.siteId}-${r.shift.id}`}
          loading={res.loading && !res.data}
          size="middle"
          scroll={{ x: 'max-content' }}
          pagination={
            visible.length > 20
              ? { pageSize: 20, showSizeChanger: false, style: { marginInline: 16 } }
              : false
          }
          locale={{ emptyText: `Không có dòng nào cho ngày ${fmtDate(date)}.` }}
        />
      </DataTableCard>
    </>
  );
}
