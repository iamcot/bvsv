'use client';

import { useSearchParams } from 'next/navigation';
import { useBadgeTab, withCount } from '../../../components/badges';
import { PlusOutlined, RightOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Input, Select, Space, Table, Tag, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { ContractDetail } from '../../../components/detail/contract-detail';
import { DetailDrawer } from '../../../components/detail-drawer';
import { ContractDrawer, hasContractFormDraft } from '../../../components/hop-dong/contract-form';
import { STATUS_TAG, fmtDate, vnd, type ContractRow } from '../../../lib/contracts';
import { CustomerPicker } from '../../../components/customer-picker';
import { useApi } from '../../../lib/use-api';

const STATUS_OPTIONS = Object.entries(STATUS_TAG)
  .filter(([k]) => k !== 'cancelled')
  .map(([value, t]) => ({ value, label: t.label }));

/** Danh sách hợp đồng (antd). Giá trị là tiền một tháng, chưa VAT. */
export default function ContractsPage() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const qStatus = useSearchParams().get('status');
  const [status, setStatus] = useState<string | undefined>(qStatus ?? undefined);
  useEffect(() => {
    // Đổi URL (bấm menu "Hợp đồng dịch vụ" hay badge) thì lọc theo URL; menu không kèm status = hiện tất cả.
    setStatus(qStatus ?? undefined);
    setPage(1);
  }, [qStatus]);
  const nExpiring = useBadgeTab('expiring');
  const [customerId, setCustomerId] = useState<string>();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  useEffect(() => setHasDraft(hasContractFormDraft()), [open]);
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      setDq(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const qs = new URLSearchParams({ page: String(page), pageSize: '20' });
  if (dq) qs.set('q', dq);
  if (status) qs.set('status', status);
  if (customerId) qs.set('customerId', customerId);
  const list = useApi<{ items: ContractRow[]; total: number }>(
    can('contracts.read') ? `/api/contracts?${qs}` : null,
  );

  if (!can('contracts.read'))
    return <Alert type="warning" showIcon message="Bạn chưa có quyền xem hợp đồng." />;

  return (
    <>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 16 }} wrap>
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Hợp đồng
          </Typography.Title>
          <Typography.Text type="secondary">
            Giá trị tính theo tháng, chưa VAT. Hợp đồng ký với cả ngân hàng hoặc một chi nhánh, gồm nhiều mục
            tiêu.
          </Typography.Text>
        </div>
        {can('contracts.write') ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
            {hasDraft ? 'Tiếp tục nhập hợp đồng' : 'Thêm hợp đồng'}
          </Button>
        ) : null}
      </Space>
      <Card style={{ marginBottom: 16 }} styles={{ body: { padding: 16 } }}>
        <Space wrap>
          <Input.Search
            allowClear
            placeholder="Số hợp đồng hoặc khách hàng"
            style={{ width: 260 }}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Select
            allowClear
            placeholder="Trạng thái"
            style={{ width: 160 }}
            options={STATUS_OPTIONS.map((o) =>
              o.value === 'expiring' ? { ...o, label: withCount(o.label, nExpiring) } : o,
            )}
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
          />
          <CustomerPicker
            placeholder="Khách hàng"
            style={{ width: 280 }}
            value={customerId}
            onChange={(v) => {
              setCustomerId(v || undefined);
              setPage(1);
            }}
          />
        </Space>
      </Card>
      {list.error ? <Alert type="error" showIcon message={list.error} style={{ marginBottom: 12 }} /> : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<ContractRow>
          rowKey="id"
          size="middle"
          loading={list.loading}
          dataSource={list.data?.items ?? []}
          pagination={{
            current: page,
            pageSize: 20,
            total: list.data?.total ?? 0,
            onChange: setPage,
            showSizeChanger: false,
          }}
          onRow={(r) => ({
            onClick: () => setOpenId(r.id),
            style: { cursor: 'pointer' },
          })}
          columns={[
            {
              title: 'Số hợp đồng',
              dataIndex: 'number',
              render: (v: string) => <b>{v}</b>,
            },
            {
              title: 'Khách hàng',
              render: (_, r) => (
                <>
                  {r.customer.name}
                  {r.customerBranch ? (
                    <div style={{ fontSize: 12, opacity: 0.7 }}>{r.customerBranch.name}</div>
                  ) : null}
                </>
              ),
            },
            { title: 'Dịch vụ', render: (_, r) => r.serviceGroup?.name ?? '—' },
            { title: 'Chi nhánh phụ trách', render: (_, r) => r.orgUnit.name },
            {
              title: 'Thời hạn',
              render: (_, r) => `${fmtDate(r.startDate)} – ${fmtDate(r.endDate)}`,
            },
            {
              title: 'Giá trị / tháng',
              align: 'right',
              render: (_, r) => vnd(r.value.monthlyExVat),
            },
            {
              title: 'Trạng thái',
              fixed: 'right',
              render: (_, r) => {
                const t = STATUS_TAG[r.displayStatus] ?? { label: r.displayStatus, color: 'default' };
                return (
                  <Tag color={t.color}>
                    {t.label}
                    {r.displayStatus === 'expiring' ? ` · còn ${r.daysLeft} ngày` : ''}
                  </Tag>
                );
              },
            },
            {
              key: 'chevron',
              title: '',
              width: 44,
              fixed: 'right',
              align: 'center',
              render: () => <RightOutlined style={{ fontSize: 12, opacity: 0.45 }} />,
            },
          ]}
          scroll={{ x: 'max-content' }}
        />
      </Card>
      <ContractDrawer
        open={open}
        onClose={() => setOpen(false)}
        onSaved={(id) => {
          setOpen(false);
          setOpenId(id);
          list.reload();
        }}
      />
      {openId ? (
        <DetailDrawer title="Hợp đồng" width={1100} onClose={() => setOpenId(null)}>
          <ContractDetail
            id={openId}
            onGone={() => {
              setOpenId(null);
              list.reload();
            }}
          />
        </DetailDrawer>
      ) : null}
    </>
  );
}
