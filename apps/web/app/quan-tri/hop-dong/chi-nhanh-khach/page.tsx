'use client';

import { PlusOutlined } from '@ant-design/icons';
import {
  App,
  Alert,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useState } from 'react';
import { useAuth } from '../../../../components/auth-provider';
import { postJson, sendJson, useApi } from '../../../../lib/use-api';

type Branch = {
  id: string;
  code: string;
  name: string;
  kind: 'head_office' | 'branch';
  address: string | null;
  isActive: boolean;
  customer: { id: string; name: string };
  _count: { sites: number; contracts: number };
};

/** Hội sở chính / chi nhánh của khách hàng (vd. ngân hàng). Mục tiêu và hợp đồng có thể gắn vào đây. */
export default function CustomerBranchesPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const [customerId, setCustomerId] = useState<string>();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const list = useApi<Branch[]>(`/api/customer-branches${customerId ? `?customerId=${customerId}` : ''}`);
  const customers = useApi<{ items: { id: string; name: string }[] }>('/api/customers/list?pageSize=200');
  const canWrite = can('contracts.write');

  async function save() {
    const v = await form.validateFields();
    const { error } = await postJson('/api/customer-branches', { ...v, address: v.address || null });
    if (error) return void message.error(error);
    message.success('Đã thêm');
    form.resetFields();
    setOpen(false);
    list.reload();
  }
  async function toggle(b: Branch, isActive: boolean) {
    const err = await sendJson('PATCH', `/api/customer-branches/${b.id}`, { isActive });
    if (err) return void message.error(err);
    list.reload();
  }

  if (!can('contracts.read'))
    return <Alert type="warning" showIcon message="Bạn chưa có quyền xem mục này." />;
  return (
    <>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 16 }} wrap>
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Chi nhánh khách hàng
          </Typography.Title>
          <Typography.Text type="secondary">
            Hội sở chính và chi nhánh của khách hàng, nằm giữa khách hàng và mục tiêu.
          </Typography.Text>
        </div>
        <Space>
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Lọc theo khách hàng"
            style={{ width: 240 }}
            options={(customers.data?.items ?? []).map((c) => ({ value: c.id, label: c.name }))}
            value={customerId}
            onChange={setCustomerId}
          />
          {canWrite ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
              Thêm chi nhánh
            </Button>
          ) : null}
        </Space>
      </Space>
      {list.error ? <Alert type="error" showIcon message={list.error} style={{ marginBottom: 12 }} /> : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<Branch>
          rowKey="id"
          size="middle"
          loading={list.loading}
          pagination={false}
          dataSource={list.data ?? []}
          columns={[
            { title: 'Khách hàng', render: (_, b) => b.customer.name },
            { title: 'Mã', dataIndex: 'code' },
            { title: 'Tên', dataIndex: 'name' },
            {
              title: 'Loại',
              render: (_, b) => (
                <Tag color={b.kind === 'head_office' ? 'blue' : 'default'}>
                  {b.kind === 'head_office' ? 'Hội sở chính' : 'Chi nhánh'}
                </Tag>
              ),
            },
            { title: 'Địa chỉ', dataIndex: 'address' },
            { title: 'Mục tiêu', align: 'right', render: (_, b) => b._count.sites },
            { title: 'Hợp đồng', align: 'right', render: (_, b) => b._count.contracts },
            {
              title: 'Hoạt động',
              render: (_, b) => (
                <Switch checked={b.isActive} disabled={!canWrite} onChange={(v) => void toggle(b, v)} />
              ),
            },
          ]}
        />
      </Card>
      <Modal
        title="Thêm chi nhánh khách hàng"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => void save()}
        okText="Lưu"
        cancelText="Hủy"
        destroyOnHidden
      >
        <Form form={form} layout="vertical" initialValues={{ kind: 'branch' }}>
          <Form.Item
            name="customerId"
            label="Khách hàng"
            rules={[{ required: true, message: 'Chọn khách hàng' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              options={(customers.data?.items ?? []).map((c) => ({ value: c.id, label: c.name }))}
            />
          </Form.Item>
          <Form.Item name="code" label="Mã" rules={[{ required: true, message: 'Nhập mã' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="name" label="Tên" rules={[{ required: true, message: 'Nhập tên' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="kind" label="Loại">
            <Select
              options={[
                { value: 'head_office', label: 'Hội sở chính' },
                { value: 'branch', label: 'Chi nhánh' },
              ]}
            />
          </Form.Item>
          <Form.Item name="address" label="Địa chỉ">
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
