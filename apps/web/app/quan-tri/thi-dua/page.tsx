'use client';

import { PlusOutlined } from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Space,
  Table,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { EmployeePicker, type EmployeeOption } from '../../../components/employee-picker';
import { SiteSelect } from '../../../components/kiem-tra/site-select';
import type { Commendation } from '../../../lib/quality';
import { fmtDate } from '../../../lib/report';
import { postJson, useApi } from '../../../lib/use-api';

type NewValues = { siteId: string; awardedOn: Dayjs; title: string; reason?: string; amount?: number };

/** Thi đua khen thưởng: ghi nhận khen thưởng cho nhân viên hoặc cả mục tiêu (kèm tiền thưởng nếu có). */
export default function CommendationsPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const [creating, setCreating] = useState(false);
  const [emp, setEmp] = useState<EmployeeOption | null>(null);
  const [form] = Form.useForm<NewValues>();
  const list = useApi<{ items: Commendation[] }>(
    can('reports.read') ? '/api/quality/commendations?pageSize=100' : null,
  );
  if (!can('reports.read'))
    return <Alert type="warning" showIcon message="Bạn chưa có quyền xem thi đua khen thưởng." />;

  return (
    <>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 16 }} wrap>
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Thi đua, khen thưởng
          </Typography.Title>
          <Typography.Text type="secondary">
            Khen thưởng cho nhân viên hoặc cả mục tiêu; để trống nhân viên nếu khen cả mục tiêu.
          </Typography.Text>
        </div>
        {can('roster.write') ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => (setEmp(null), setCreating(true))}>
            Ghi nhận khen thưởng
          </Button>
        ) : null}
      </Space>
      <Card styles={{ body: { padding: 0 } }}>
        <Table<Commendation>
          rowKey="id"
          loading={list.loading}
          dataSource={list.data?.items ?? []}
          pagination={{ pageSize: 20, showSizeChanger: false }}
          columns={[
            { title: 'Ngày', dataIndex: 'awardedOn', render: (d: string) => fmtDate(d) },
            { title: 'Danh hiệu, hình thức', dataIndex: 'title' },
            {
              title: 'Nhân viên',
              dataIndex: 'employeeName',
              render: (n: string | null) => n ?? 'Cả mục tiêu',
            },
            { title: 'Mục tiêu', dataIndex: 'siteName' },
            { title: 'Lý do', dataIndex: 'reason' },
            {
              title: 'Tiền thưởng',
              dataIndex: 'amount',
              align: 'right',
              render: (v: number | null) => (v === null ? '–' : `${v.toLocaleString('vi-VN')} đ`),
            },
          ]}
        />
      </Card>
      <Modal
        title="Ghi nhận khen thưởng"
        open={creating}
        okText="Lưu"
        cancelText="Hủy"
        onCancel={() => setCreating(false)}
        onOk={() => form.submit()}
        destroyOnHidden
      >
        <Form<NewValues>
          form={form}
          layout="vertical"
          initialValues={{ awardedOn: dayjs() }}
          onFinish={async (v) => {
            const { error } = await postJson('/api/quality/commendations', {
              ...v,
              awardedOn: v.awardedOn.format('YYYY-MM-DD'),
              employeeId: emp?.id,
            });
            if (error) return void message.error(error);
            message.success('Đã ghi nhận');
            setCreating(false);
            list.reload();
          }}
        >
          <Form.Item name="siteId" label="Mục tiêu" rules={[{ required: true, message: 'Chọn mục tiêu' }]}>
            <SiteSelect />
          </Form.Item>
          <div style={{ marginBottom: 24 }}>
            <EmployeePicker value={emp} onChange={setEmp} label="Nhân viên (không bắt buộc)" />
          </div>
          <Form.Item
            name="title"
            label="Danh hiệu, hình thức"
            rules={[{ required: true, message: 'Nhập danh hiệu' }]}
          >
            <Input maxLength={200} placeholder="Vd. Bảo vệ xuất sắc tháng 12" />
          </Form.Item>
          <Form.Item name="awardedOn" label="Ngày" rules={[{ required: true }]}>
            <DatePicker format="DD/MM/YYYY" allowClear={false} />
          </Form.Item>
          <Form.Item name="reason" label="Lý do">
            <Input.TextArea rows={3} maxLength={1000} />
          </Form.Item>
          <Form.Item name="amount" label="Tiền thưởng (đồng)">
            <InputNumber min={0} step={50000} style={{ width: 200 }} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
