'use client';

import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  InputNumber,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useMemo, useState } from 'react';
import { useAuth } from '../auth-provider';
import { CoursesTab } from '../chung-chi/courses-tab';
import type { CertType } from '../chung-chi/types';
import { fmt } from '../chung-chi/types';
import { useWorkUnit } from '../work-unit';
import { postJson, sendJson, useApi } from '../../lib/use-api';

type Cover = {
  siteId: string;
  siteCode: string;
  siteName: string;
  customerId: string;
  customerName: string;
  unitName: string;
  guards: number;
  certified: number;
  minimum: number;
  missing: number;
  status: 'none' | 'ok' | 'short';
};
type Coverage = { today: string; shortSites: number; items: Cover[] };
type DueRow = {
  certificateId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  orgUnitName: string;
  typeId: string;
  typeName: string;
  expiresOn: string;
  daysLeft: number;
};
type Due = {
  today: string;
  nextCourse: { id: string; title: string; startsOn: string } | null;
  items: DueRow[];
};

/** Huấn luyện PCCC và CNCH (D10): góc nhìn riêng trên dữ liệu chứng chỉ và khóa đào tạo của D5. */
export function SafetyTrainingPage() {
  const { can } = useAuth();
  const types = useApi<CertType[]>('/api/certificate-types');
  if (!can('people.read')) return <Alert type="warning" showIcon message="Bạn chưa có quyền xem mục này." />;
  return (
    <>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Huấn luyện PCCC và CNCH
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        Khóa huấn luyện phòng cháy chữa cháy, cứu nạn cứu hộ; mục tiêu có đủ người còn chứng chỉ hay chưa;
        chứng chỉ sắp hết hạn cần đưa đi huấn luyện lại. Người đạt khóa được cấp chứng chỉ tự động và tính vào
        độ phủ.
      </Typography.Paragraph>
      <Tabs
        destroyOnHidden
        defaultActiveKey="phu"
        items={[
          { key: 'phu', label: 'Độ phủ theo mục tiêu', children: <CoverageTab /> },
          { key: 'han', label: 'Đến hạn huấn luyện lại', children: <DueTab /> },
          {
            key: 'khoa',
            label: 'Khóa huấn luyện',
            children: <CoursesTab types={types.data ?? []} category="fire" />,
          },
        ]}
      />
    </>
  );
}

function CoverageTab() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const { scoped } = useWorkUnit();
  const canWrite = can('sites.write');
  const [customerId, setCustomerId] = useState<string | undefined>();
  const [onlyShort, setOnlyShort] = useState(false);
  const qs = new URLSearchParams();
  if (customerId) qs.set('customerId', customerId);
  if (onlyShort) qs.set('onlyShort', '1');
  const list = useApi<Coverage>(scoped(`/api/safety-training/coverage?${qs}`));
  const all = useApi<Coverage>(scoped('/api/safety-training/coverage'));
  const customers = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of all.data?.items ?? []) m.set(r.customerId, r.customerName);
    return [...m].map(([value, label]) => ({ value, label }));
  }, [all.data]);

  async function setMin(r: Cover, minimum: number | null) {
    if (minimum === null || minimum === r.minimum) return;
    const err = await sendJson('PUT', `/api/safety-training/sites/${r.siteId}/minimum`, { minimum });
    if (err) return void message.error(err);
    list.reload();
    all.reload();
  }

  return (
    <>
      <Space wrap style={{ marginBottom: 12 }}>
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="Khách hàng"
          style={{ width: 240 }}
          value={customerId}
          onChange={setCustomerId}
          options={customers}
        />
        <Checkbox checked={onlyShort} onChange={(e) => setOnlyShort(e.target.checked)}>
          Chỉ mục tiêu thiếu người
          {all.data ? ` (${all.data.shortSites})` : ''}
        </Checkbox>
        <span style={{ color: '#888', fontSize: 12 }}>
          Số tối thiểu mặc định 0 (không yêu cầu). Đếm người đang làm tại mục tiêu có chứng chỉ PCCC hoặc CNCH
          còn hạn.
        </span>
      </Space>
      {list.error ? <Alert type="error" showIcon message={list.error} style={{ marginBottom: 12 }} /> : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<Cover>
          rowKey="siteId"
          size="middle"
          loading={list.loading}
          dataSource={list.data?.items ?? []}
          scroll={{ x: 'max-content' }}
          pagination={{ pageSize: 50, showSizeChanger: false, hideOnSinglePage: true }}
          onRow={(r) => ({ style: r.status === 'short' ? { background: '#fff1f0' } : undefined })}
          columns={[
            {
              title: 'Mục tiêu',
              render: (_, r) => (
                <>
                  <b>{r.siteName}</b>
                  <div style={{ color: '#888', fontSize: 12 }}>
                    {r.siteCode} · {r.unitName}
                  </div>
                </>
              ),
            },
            { title: 'Khách hàng', dataIndex: 'customerName' },
            { title: 'Đang làm', dataIndex: 'guards', align: 'right' },
            { title: 'Có chứng chỉ còn hạn', dataIndex: 'certified', align: 'right' },
            {
              title: 'Tối thiểu',
              align: 'right',
              render: (_, r) =>
                canWrite ? (
                  <InputNumber
                    size="small"
                    min={0}
                    max={999}
                    defaultValue={r.minimum}
                    style={{ width: 72 }}
                    onBlur={(e) => void setMin(r, e.target.value === '' ? null : Number(e.target.value))}
                    onPressEnter={(e) => e.currentTarget.blur()}
                  />
                ) : (
                  r.minimum
                ),
            },
            {
              title: 'Tình trạng',
              render: (_, r) =>
                r.status === 'short' ? (
                  <Tag color="red">Thiếu {r.missing} người</Tag>
                ) : r.status === 'ok' ? (
                  <Tag color="green">Đủ</Tag>
                ) : (
                  <span style={{ color: '#888' }}>Không yêu cầu</span>
                ),
            },
          ]}
        />
      </Card>
    </>
  );
}

function DueTab() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const canWrite = can('people.write');
  const [days, setDays] = useState(90);
  const [sel, setSel] = useState<string[]>([]);
  const due = useApi<Due>(`/api/safety-training/due?withinDays=${days}`);
  const next = due.data?.nextCourse ?? null;

  async function enroll() {
    if (!next) return;
    const { error } = await postJson(`/api/training-courses/${next.id}/attendees`, { employeeIds: sel });
    if (error) return void message.error(error);
    message.success(`Đã ghi danh ${sel.length} người vào "${next.title}"`);
    setSel([]);
  }

  return (
    <>
      <Space wrap style={{ marginBottom: 12 }}>
        <Select
          value={days}
          onChange={setDays}
          style={{ width: 200 }}
          options={[
            { value: 30, label: 'Hết hạn trong 30 ngày' },
            { value: 60, label: 'Hết hạn trong 60 ngày' },
            { value: 90, label: 'Hết hạn trong 90 ngày' },
            { value: 180, label: 'Hết hạn trong 180 ngày' },
          ]}
        />
        {canWrite ? (
          next ? (
            <Button type="primary" disabled={!sel.length} onClick={() => void enroll()}>
              Ghi danh {sel.length || ''} người vào khóa sắp tới: {next.title} ({fmt(next.startsOn)})
            </Button>
          ) : (
            <span style={{ color: '#888' }}>
              Chưa có khóa PCCC/CNCH sắp tới; lập khóa ở tab "Khóa huấn luyện".
            </span>
          )
        ) : null}
      </Space>
      {due.error ? <Alert type="error" showIcon message={due.error} style={{ marginBottom: 12 }} /> : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<DueRow>
          rowKey="employeeId"
          size="middle"
          loading={due.loading}
          dataSource={due.data?.items ?? []}
          scroll={{ x: 'max-content' }}
          pagination={{ pageSize: 50, showSizeChanger: false, hideOnSinglePage: true }}
          rowSelection={
            canWrite && next ? { selectedRowKeys: sel, onChange: (k) => setSel(k as string[]) } : undefined
          }
          columns={[
            { title: 'Nhân viên', render: (_, r) => <b>{r.employeeName}</b> },
            { title: 'Mã', dataIndex: 'employeeCode' },
            { title: 'Đơn vị', dataIndex: 'orgUnitName' },
            { title: 'Chứng chỉ', dataIndex: 'typeName' },
            { title: 'Hết hạn', render: (_, r) => fmt(r.expiresOn) },
            {
              title: 'Còn lại',
              render: (_, r) =>
                r.daysLeft < 0 ? (
                  <Tag color="red">Quá hạn {-r.daysLeft} ngày</Tag>
                ) : (
                  <Tag color={r.daysLeft <= 30 ? 'volcano' : r.daysLeft <= 60 ? 'orange' : 'gold'}>
                    {r.daysLeft} ngày
                  </Tag>
                ),
            },
          ]}
        />
      </Card>
    </>
  );
}
