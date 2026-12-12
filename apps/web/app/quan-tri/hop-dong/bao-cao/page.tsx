'use client';

import { DownloadOutlined } from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  InputNumber,
  Row,
  Segmented,
  Space,
  Statistic,
  Table,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { useAuth } from '../../../../components/auth-provider';
import { fmtDate, vnd } from '../../../../lib/contracts';
import { downloadFile, useApi } from '../../../../lib/use-api';

type Col = { key: string; label: string; type?: 'text' | 'money' | 'int' | 'date' };
type Report = { title: string; date: string; columns: Col[]; rows: Record<string, string | number | null>[] };

const TYPES = [
  { value: 'expiring', label: 'Sắp hết hạn' },
  { value: 'by-customer', label: 'Theo khách hàng' },
  { value: 'by-branch', label: 'Theo chi nhánh' },
  { value: 'all', label: 'Tất cả hợp đồng' },
  { value: 'guards', label: 'Số bảo vệ' },
  { value: 'amendments', label: 'Phụ lục' },
];

/** Tổng cộng các cột tiền/số để hiện thẻ thống kê trên bảng. */
function totals(r: Report) {
  const out: { label: string; value: number; money: boolean }[] = [
    { label: 'Số dòng', value: r.rows.length, money: false },
  ];
  for (const c of r.columns) {
    if (c.type !== 'money' && !(c.type === 'int' && ['qty', 'required', 'rostered'].includes(c.key)))
      continue;
    out.push({
      label: c.label,
      value: r.rows.reduce((s, x) => s + Number(x[c.key] ?? 0), 0),
      money: c.type === 'money',
    });
  }
  return out.slice(0, 4);
}

export default function ContractReportsPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const [type, setType] = useState('expiring');
  const [day, setDay] = useState<Dayjs>(dayjs());
  const [within, setWithin] = useState(90);
  const [range, setRange] = useState<[Dayjs, Dayjs]>([dayjs().startOf('year'), dayjs()]);
  const qs = new URLSearchParams({ date: day.format('YYYY-MM-DD') });
  if (type === 'expiring') qs.set('withinDays', String(within));
  if (type === 'amendments') {
    qs.set('from', range[0].format('YYYY-MM-DD'));
    qs.set('to', range[1].format('YYYY-MM-DD'));
  }
  const report = useApi<Report>(can('contracts.read') ? `/api/contract-reports/${type}?${qs}` : null);
  const r = report.data;
  if (!can('contracts.read'))
    return <Alert type="warning" showIcon message="Bạn chưa có quyền xem báo cáo hợp đồng." />;

  async function exportXlsx() {
    const err = await downloadFile(
      `/api/contract-reports/${type}?${qs}&format=xlsx`,
      `bao-cao-hop-dong-${type}-${day.format('YYYY-MM-DD')}.xlsx`,
    );
    if (err) message.error(err);
  }

  return (
    <>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Báo cáo hợp đồng
      </Typography.Title>
      <Card style={{ marginBottom: 16 }} styles={{ body: { padding: 16 } }}>
        <Space wrap size="middle">
          <Segmented options={TYPES} value={type} onChange={(v) => setType(String(v))} />
          <DatePicker allowClear={false} format="DD/MM/YYYY" value={day} onChange={(v) => v && setDay(v)} />
          {type === 'expiring' ? (
            <Space>
              Trong
              <InputNumber min={1} max={3650} value={within} onChange={(v) => setWithin(v ?? 90)} />
              ngày tới
            </Space>
          ) : null}
          {type === 'amendments' ? (
            <DatePicker.RangePicker
              allowClear={false}
              format="DD/MM/YYYY"
              value={range}
              onChange={(v) => v?.[0] && v[1] && setRange([v[0], v[1]])}
            />
          ) : null}
          <Button icon={<DownloadOutlined />} type="primary" onClick={() => void exportXlsx()}>
            Xuất Excel
          </Button>
        </Space>
      </Card>
      {report.error ? (
        <Alert type="error" showIcon message={report.error} style={{ marginBottom: 16 }} />
      ) : null}
      {r ? (
        <>
          <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
            {totals(r).map((t) => (
              <Col key={t.label} xs={12} lg={6}>
                <Card size="small">
                  <Statistic
                    title={t.label}
                    value={t.value}
                    formatter={(v) => (t.money ? vnd(Number(v)) : Number(v).toLocaleString('vi-VN'))}
                  />
                </Card>
              </Col>
            ))}
          </Row>
          <Card title={r.title} extra={<span>Tính tại {fmtDate(r.date)}</span>}>
            <Table
              rowKey={(_, i) => String(i)}
              size="middle"
              loading={report.loading}
              dataSource={r.rows}
              scroll={{ x: 'max-content' }}
              pagination={{ pageSize: 20, showSizeChanger: false }}
              columns={r.columns.map((c) => ({
                title: c.label,
                dataIndex: c.key,
                align: c.type === 'money' || c.type === 'int' ? ('right' as const) : undefined,
                render: (v: string | number | null) =>
                  v == null || v === ''
                    ? '—'
                    : c.type === 'money'
                      ? vnd(v as number)
                      : c.type === 'date'
                        ? fmtDate(String(v))
                        : v,
              }))}
            />
          </Card>
        </>
      ) : null}
    </>
  );
}
