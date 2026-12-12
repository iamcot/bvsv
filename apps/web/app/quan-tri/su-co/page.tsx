'use client';

import { useSearchParams } from 'next/navigation';
import { useBadgeTab, withCount } from '../../../components/badges';
import { PlusOutlined } from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  DatePicker,
  Form,
  Input,
  Modal,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { SiteSelect } from '../../../components/kiem-tra/site-select';
import { SEVERITY_TAG } from '../../../lib/inspection';
import { CASE_STATUS_TAG, INCIDENT_CATEGORY, type Incident } from '../../../lib/quality';
import { postJson, useApi } from '../../../lib/use-api';

type NewValues = {
  siteId: string;
  occurredAt: Dayjs;
  category: string;
  severity: string;
  description: string;
  action?: string;
};

/** Sự cố an ninh tại mục tiêu: ghi nhận (cán bộ chấm công cũng ghi được) và đóng khi đã xử lý xong. */
export default function IncidentsPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const qStatus = useSearchParams().get('status');
  const [status, setStatus] = useState(qStatus ?? '');
  useEffect(() => {
    if (qStatus) setStatus(qStatus);
  }, [qStatus]);
  const nOpen = useBadgeTab('open');
  const [creating, setCreating] = useState(false);
  const [closing, setClosing] = useState<Incident | null>(null);
  const [text, setText] = useState('');
  const [form] = Form.useForm<NewValues>();
  const list = useApi<{ items: Incident[] }>(
    can('reports.read') ? `/api/quality/incidents?pageSize=100${status ? `&status=${status}` : ''}` : null,
  );
  if (!can('reports.read'))
    return <Alert type="warning" showIcon message="Bạn chưa có quyền xem sự cố an ninh." />;
  const done = (error: string | null) => {
    if (error) return void message.error(error);
    message.success('Đã cập nhật');
    list.reload();
  };

  return (
    <>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 16 }} wrap>
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Sự cố an ninh
          </Typography.Title>
          <Typography.Text type="secondary">
            Mất cắp, cháy nổ, xâm nhập, gây rối, tai nạn tại mục tiêu và kết quả xử lý.
          </Typography.Text>
        </div>
        {can('attendance.write') ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
            Ghi nhận sự cố
          </Button>
        ) : null}
      </Space>
      <Segmented
        style={{ marginBottom: 12 }}
        value={status}
        onChange={(v) => setStatus(String(v))}
        options={[
          { value: '', label: 'Tất cả' },
          { value: 'open', label: withCount('Chưa đóng', nOpen) },
          { value: 'closed', label: 'Đã đóng' },
        ]}
      />
      <Card styles={{ body: { padding: 0 } }}>
        <Table<Incident>
          rowKey="id"
          loading={list.loading}
          dataSource={list.data?.items ?? []}
          pagination={{ pageSize: 20, showSizeChanger: false }}
          columns={[
            {
              title: 'Thời điểm',
              dataIndex: 'occurredAt',
              render: (d: string) => dayjs(d).format('DD/MM/YYYY HH:mm'),
            },
            { title: 'Mục tiêu', dataIndex: 'siteName' },
            { title: 'Loại', dataIndex: 'category', render: (c: string) => INCIDENT_CATEGORY[c] ?? c },
            {
              title: 'Mức độ',
              dataIndex: 'severity',
              render: (s: Incident['severity']) => (
                <Tag color={SEVERITY_TAG[s].color}>{SEVERITY_TAG[s].label}</Tag>
              ),
            },
            {
              title: 'Diễn biến',
              dataIndex: 'description',
              render: (t: string, r) => (
                <div>
                  {t}
                  {r.action ? (
                    <div>
                      <Typography.Text type="secondary">Xử lý ban đầu: {r.action}</Typography.Text>
                    </div>
                  ) : null}
                  {r.resolution ? (
                    <div>
                      <Typography.Text type="secondary">Kết quả: {r.resolution}</Typography.Text>
                    </div>
                  ) : null}
                </div>
              ),
            },
            {
              title: 'Trạng thái',
              dataIndex: 'status',
              render: (s: Incident['status']) => (
                <Tag color={CASE_STATUS_TAG[s].color}>{s === 'closed' ? 'Đã đóng' : 'Chưa đóng'}</Tag>
              ),
            },
            {
              title: '',
              fixed: 'right',
              render: (_: unknown, r) =>
                can('roster.write') && r.status !== 'closed' ? (
                  <Button size="small" type="primary" onClick={() => (setClosing(r), setText(''))}>
                    Đóng sự cố
                  </Button>
                ) : null,
            },
          ]}
        />
      </Card>
      <Modal
        title="Ghi nhận sự cố"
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
          initialValues={{ occurredAt: dayjs(), severity: 'minor', category: 'other' }}
          onFinish={async (v) => {
            const { error } = await postJson('/api/quality/incidents', {
              ...v,
              occurredAt: v.occurredAt.toISOString(),
            });
            if (!error) setCreating(false);
            done(error);
          }}
        >
          <Form.Item name="siteId" label="Mục tiêu" rules={[{ required: true, message: 'Chọn mục tiêu' }]}>
            <SiteSelect />
          </Form.Item>
          <Form.Item name="occurredAt" label="Thời điểm xảy ra" rules={[{ required: true }]}>
            <DatePicker showTime format="DD/MM/YYYY HH:mm" allowClear={false} />
          </Form.Item>
          <Space>
            <Form.Item name="category" label="Loại sự cố">
              <Select
                style={{ width: 200 }}
                options={Object.entries(INCIDENT_CATEGORY).map(([value, label]) => ({ value, label }))}
              />
            </Form.Item>
            <Form.Item name="severity" label="Mức độ">
              <Select
                style={{ width: 170 }}
                options={Object.entries(SEVERITY_TAG).map(([value, t]) => ({ value, label: t.label }))}
              />
            </Form.Item>
          </Space>
          <Form.Item
            name="description"
            label="Diễn biến"
            rules={[{ required: true, message: 'Nhập diễn biến' }]}
          >
            <Input.TextArea rows={4} maxLength={2000} />
          </Form.Item>
          <Form.Item name="action" label="Xử lý ban đầu tại chỗ">
            <Input.TextArea rows={2} maxLength={1000} />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title="Đóng sự cố"
        open={!!closing}
        okText="Xác nhận"
        cancelText="Hủy"
        okButtonProps={{ disabled: !text.trim() }}
        onCancel={() => setClosing(null)}
        onOk={async () => {
          if (!closing) return;
          const { error } = await postJson(`/api/quality/incidents/${closing.id}/close`, {
            resolution: text.trim(),
          });
          setClosing(null);
          done(error);
        }}
      >
        <Typography.Paragraph>{closing?.description}</Typography.Paragraph>
        <Input.TextArea
          rows={3}
          maxLength={1000}
          placeholder="Kết quả xử lý, biện pháp phòng ngừa"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Modal>
    </>
  );
}
