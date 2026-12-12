'use client';

import { PlusOutlined } from '@ant-design/icons';
import {
  App,
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Typography,
} from 'antd';
import { useState } from 'react';
import { useAuth } from '../../../../components/auth-provider';
import { postJson, sendJson, useApi } from '../../../../lib/use-api';

type Svc = {
  id: string;
  code: string;
  name: string;
  hoursPerDay: number;
  schedule: 'all_days' | 'workdays';
  isActive: boolean;
};

/** Loại dịch vụ: số giờ yêu cầu mỗi ngày và lịch (mọi ngày / ngày làm việc). Cơ sở cho nghiệm thu theo giờ ở C4. */
export default function ServiceTypesPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const list = useApi<Svc[]>('/api/service-types');
  const canWrite = can('contracts.write');

  async function save() {
    const v = await form.validateFields();
    const { error } = await postJson('/api/service-types', v);
    if (error) return void message.error(error);
    message.success('Đã thêm');
    form.resetFields();
    setOpen(false);
    list.reload();
  }
  async function toggle(s: Svc, isActive: boolean) {
    const err = await sendJson('PATCH', `/api/service-types/${s.id}`, { isActive });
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
            Loại dịch vụ
          </Typography.Title>
          <Typography.Text type="secondary">
            Ví dụ bảo vệ 24/7, 12 giờ, hành chính. Số giờ yêu cầu dùng để nghiệm thu theo giờ.
          </Typography.Text>
        </div>
        {canWrite ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
            Thêm loại dịch vụ
          </Button>
        ) : null}
      </Space>
      {list.error ? <Alert type="error" showIcon message={list.error} style={{ marginBottom: 12 }} /> : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<Svc>
          rowKey="id"
          size="middle"
          loading={list.loading}
          pagination={false}
          dataSource={list.data ?? []}
          columns={[
            { title: 'Mã', dataIndex: 'code' },
            { title: 'Tên', dataIndex: 'name' },
            { title: 'Giờ/ngày', dataIndex: 'hoursPerDay', align: 'right' },
            { title: 'Lịch', render: (_, s) => (s.schedule === 'all_days' ? 'Mọi ngày' : 'Ngày làm việc') },
            {
              title: 'Hoạt động',
              render: (_, s) => (
                <Switch checked={s.isActive} disabled={!canWrite} onChange={(v) => void toggle(s, v)} />
              ),
            },
          ]}
        />
      </Card>
      <Modal
        title="Thêm loại dịch vụ"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => void save()}
        okText="Lưu"
        cancelText="Hủy"
        destroyOnHidden
      >
        <Form form={form} layout="vertical" initialValues={{ hoursPerDay: 24, schedule: 'all_days' }}>
          <Form.Item name="code" label="Mã" rules={[{ required: true, message: 'Nhập mã' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="name" label="Tên" rules={[{ required: true, message: 'Nhập tên' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="hoursPerDay" label="Số giờ yêu cầu mỗi ngày">
            <InputNumber min={1} max={24} />
          </Form.Item>
          <Form.Item name="schedule" label="Lịch">
            <Select
              options={[
                { value: 'all_days', label: 'Mọi ngày' },
                { value: 'workdays', label: 'Ngày làm việc' },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
