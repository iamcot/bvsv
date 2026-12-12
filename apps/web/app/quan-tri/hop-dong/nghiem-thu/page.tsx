'use client';

import { useBadgeTab, withCount } from '../../../../components/badges';
import { Alert, App, Button, Card, DatePicker, Segmented, Space, Table, Tag, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../../components/auth-provider';
import { vnd } from '../../../../lib/contracts';
import { postJson, useApi } from '../../../../lib/use-api';

type Row = {
  contractId: string;
  contractNumber: string;
  customer: string;
  siteId: string;
  site: string;
  month: string;
  status: 'none' | 'draft' | 'approved' | 'confirmed' | 'sent';
  statusLabel: string;
  reportId: string | null;
  amount: number | null;
  total: number | null;
  actualHours: number | null;
  requiredHours: number | null;
  unlockedDays: number | null;
};

const COLOR: Record<Row['status'], string> = {
  none: 'default',
  draft: 'gold',
  approved: 'blue',
  confirmed: 'cyan',
  sent: 'green',
};
const FILTERS_BASE = [
  { value: 'all', label: 'Tất cả' },
  { value: 'none', label: 'Chưa lập' },
  { value: 'draft', label: 'Nháp' },
  { value: 'approved', label: 'Đã duyệt' },
  { value: 'confirmed', label: 'Đã xác nhận' },
  { value: 'sent', label: 'Đã chuyển kế toán' },
];

/** Nghiệm thu theo giờ: mỗi mục tiêu một biên bản mỗi tháng. */
export default function AcceptancePage() {
  const { can } = useAuth();
  const router = useRouter();
  const { message } = App.useApp();
  const [month, setMonth] = useState<Dayjs>(dayjs().subtract(1, 'month'));
  // ?tab=phe-duyet: biên bản nháp chờ duyệt; ?tab=xac-nhan: đã duyệt, chờ xác nhận;
  // ?tab=bien-ban: đã xác nhận (mở để in biên bản); ?tab=khoa-ky: đã chuyển kế toán (kỳ đã chốt).
  const tab = useSearchParams().get('tab');
  const TAB_STATUS: Record<string, string> = {
    'phe-duyet': 'draft',
    'xac-nhan': 'approved',
    'bien-ban': 'confirmed',
    'khoa-ky': 'sent',
  };
  const [status, setStatus] = useState((tab && TAB_STATUS[tab]) || 'all');
  useEffect(() => {
    if (tab && TAB_STATUS[tab]) setStatus(TAB_STATUS[tab]);
  }, [tab]);
  const nDraft = useBadgeTab('draft');
  const nApproved = useBadgeTab('approved');
  const FILTERS = FILTERS_BASE.map((f) =>
    f.value === 'draft'
      ? { ...f, label: withCount(f.label, nDraft) }
      : f.value === 'approved'
        ? { ...f, label: withCount(f.label, nApproved) }
        : f,
  );
  const m = month.format('YYYY-MM');
  const list = useApi<{ rows: Row[] }>(
    can('contracts.read')
      ? `/api/acceptances?month=${m}${status !== 'all' ? `&status=${status}` : ''}`
      : null,
  );
  if (!can('contracts.read'))
    return <Alert type="warning" showIcon message="Bạn chưa có quyền xem nghiệm thu." />;

  async function prepare(r: Row) {
    const { data, error } = await postJson<{ id: string }>('/api/acceptances', {
      contractId: r.contractId,
      siteId: r.siteId,
      month: r.month,
    });
    if (error || !data) return void message.error(error ?? 'Không lập được');
    router.push(`/quan-tri/hop-dong/nghiem-thu/${data.id}`);
  }

  return (
    <>
      <Typography.Title level={3} style={{ marginTop: 0 }}>
        Nghiệm thu theo giờ
      </Typography.Title>
      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap size="middle">
          <DatePicker
            picker="month"
            allowClear={false}
            format="MM/YYYY"
            value={month}
            onChange={(v) => v && setMonth(v)}
          />
          <Segmented options={FILTERS} value={status} onChange={(v) => setStatus(String(v))} />
        </Space>
      </Card>
      {list.error ? <Alert type="error" showIcon message={list.error} style={{ marginBottom: 16 }} /> : null}
      <Card>
        <Table<Row>
          rowKey={(r) => `${r.contractId}|${r.siteId}`}
          loading={list.loading}
          dataSource={list.data?.rows ?? []}
          pagination={{ pageSize: 20, showSizeChanger: false }}
          scroll={{ x: 'max-content' }}
          columns={[
            { title: 'Hợp đồng', dataIndex: 'contractNumber' },
            { title: 'Khách hàng', dataIndex: 'customer' },
            { title: 'Mục tiêu', dataIndex: 'site' },
            { title: 'Trạng thái', render: (_, r) => <Tag color={COLOR[r.status]}>{r.statusLabel}</Tag> },
            {
              title: 'Giờ thực tế / phải có',
              align: 'right',
              render: (_, r) => (r.actualHours == null ? '—' : `${r.actualHours} / ${r.requiredHours}`),
            },
            {
              title: 'Thành tiền (chưa VAT)',
              align: 'right',
              render: (_, r) => (r.amount == null ? '—' : vnd(r.amount)),
            },
            {
              title: '',
              fixed: 'right',
              render: (_, r) =>
                r.reportId ? (
                  <Button
                    type="link"
                    onClick={() => router.push(`/quan-tri/hop-dong/nghiem-thu/${r.reportId}`)}
                  >
                    Mở biên bản
                  </Button>
                ) : can('contracts.write') ? (
                  <Button type="link" onClick={() => void prepare(r)}>
                    Lập biên bản
                  </Button>
                ) : null,
            },
          ]}
        />
      </Card>
    </>
  );
}
