'use client';

import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import {
  App,
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Typography,
} from 'antd';
import { useState } from 'react';
import { vnd } from '../../../../lib/contracts';
import { useAuth } from '../../../../components/auth-provider';
import { postJson, sendJson, useApi } from '../../../../lib/use-api';

type Svc = {
  id: string;
  code: string;
  name: string;
  hoursPerDay: number;
  schedule: 'all_days' | 'workdays';
  unitPrice: number | null;
  isActive: boolean;
  usedLines?: number;
  canDelete?: boolean;
};

/** Loại dịch vụ: số giờ yêu cầu mỗi ngày và lịch (mọi ngày / ngày làm việc). Cơ sở cho nghiệm thu theo giờ ở C4. */
export default function ServiceTypesPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Svc | null>(null);
  const [form] = Form.useForm();
  const list = useApi<Svc[]>('/api/service-types');
  const canWrite = can('contracts.write');

  async function save() {
    const v = await form.validateFields();
    if (editing) {
      const err = await sendJson('PATCH', `/api/service-types/${editing.id}`, v);
      if (err) return void message.error(err);
      message.success('Đã lưu');
    } else {
      const { error } = await postJson('/api/service-types', v);
      if (error) return void message.error(error);
      message.success('Đã thêm');
    }
    form.resetFields();
    setOpen(false);
    setEditing(null);
    list.reload();
  }
  function openForm(s?: Svc) {
    setEditing(s ?? null);
    form.setFieldsValue(
      s
        ? {
            code: s.code,
            name: s.name,
            hoursPerDay: s.hoursPerDay,
            schedule: s.schedule,
            unitPrice: s.unitPrice,
          }
        : { code: '', name: '', hoursPerDay: 24, schedule: 'all_days', unitPrice: null },
    );
    setOpen(true);
  }
  async function remove(s: Svc) {
    const err = await sendJson('DELETE', `/api/service-types/${s.id}`);
    if (err) return void message.error(err);
    message.success('Đã xóa');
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
            Đơn giá dịch vụ
          </Typography.Title>
          <Typography.Text type="secondary">
            Các loại dịch vụ dùng trong hợp đồng: 24/24, 12 giờ, hành chính… kèm đơn giá gợi ý. Số giờ yêu cầu
            dùng để nghiệm thu theo giờ. Mục chưa dùng ở hợp đồng nào thì xóa được.
          </Typography.Text>
        </div>
        {canWrite ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm()}>
            Thêm dịch vụ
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
            {
              title: 'Đơn giá (VNĐ/tháng)',
              dataIndex: 'unitPrice',
              align: 'right',
              render: (n: number | null) => (n == null ? '—' : vnd(n)),
            },
            { title: 'Lịch', render: (_, s) => (s.schedule === 'all_days' ? 'Mọi ngày' : 'Ngày làm việc') },
            {
              title: 'Đang dùng',
              dataIndex: 'usedLines',
              align: 'right',
              render: (n?: number) => `${n ?? 0} dòng HĐ`,
            },
            {
              title: 'Hoạt động',
              render: (_, s) => (
                <Switch checked={s.isActive} disabled={!canWrite} onChange={(v) => void toggle(s, v)} />
              ),
            },
            ...(canWrite
              ? [
                  {
                    title: '',
                    align: 'right' as const,
                    render: (_: unknown, s: Svc) => (
                      <Space>
                        <Button size="small" icon={<EditOutlined />} onClick={() => openForm(s)}>
                          Sửa
                        </Button>
                        {s.canDelete ? (
                          <Popconfirm
                            title="Xóa dịch vụ này?"
                            okText="Xóa"
                            cancelText="Hủy"
                            onConfirm={() => void remove(s)}
                          >
                            <Button size="small" danger icon={<DeleteOutlined />} aria-label="Xóa" />
                          </Popconfirm>
                        ) : null}
                      </Space>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Card>
      <Modal
        title={editing ? 'Sửa dịch vụ' : 'Thêm dịch vụ'}
        open={open}
        onCancel={() => {
          setOpen(false);
          setEditing(null);
        }}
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
          <Form.Item
            name="unitPrice"
            label="Đơn giá (VNĐ/tháng cho một vị trí)"
            extra="Gợi ý sẵn khi thêm dòng dịch vụ vào hợp đồng; vẫn sửa được từng dòng."
          >
            <InputNumber<number>
              min={0}
              style={{ width: '100%' }}
              formatter={(v) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
              parser={(v) => Number((v ?? '').replace(/\./g, ''))}
            />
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
