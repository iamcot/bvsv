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
import { CASE_STATUS_TAG, type Complaint } from '../../../lib/quality';
import { fmtDate } from '../../../lib/report';
import { postJson, useApi } from '../../../lib/use-api';

type NewValues = { siteId: string; receivedOn: Dayjs; reporter?: string; content: string; severity: string };

/** Phản ánh khách hàng: ghi nhận, tiếp nhận, đóng. Phản ánh quá 24 giờ chưa tiếp nhận được đánh dấu và nhắc cán bộ phụ trách. */
export default function ComplaintsPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const qStatus = useSearchParams().get('status');
  const [status, setStatus] = useState(qStatus ?? '');
  useEffect(() => {
    if (qStatus) setStatus(qStatus);
  }, [qStatus]);
  const nOpen = useBadgeTab('open');
  const [creating, setCreating] = useState(false);
  const [act, setAct] = useState<{ c: Complaint; mode: 'handle' | 'close' } | null>(null);
  const [text, setText] = useState('');
  const [form] = Form.useForm<NewValues>();
  const list = useApi<{ items: Complaint[] }>(
    can('reports.read') ? `/api/quality/complaints?pageSize=100${status ? `&status=${status}` : ''}` : null,
  );
  if (!can('reports.read'))
    return <Alert type="warning" showIcon message="Bạn chưa có quyền xem phản ánh khách hàng." />;
  const canWrite = can('roster.write');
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
            Phản ánh khách hàng
          </Typography.Title>
          <Typography.Text type="secondary">
            Phản ánh chưa tiếp nhận quá 24 giờ được tô đỏ và nhắc cán bộ phụ trách.
          </Typography.Text>
        </div>
        {canWrite ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
            Ghi nhận phản ánh
          </Button>
        ) : null}
      </Space>
      <Segmented
        style={{ marginBottom: 12 }}
        value={status}
        onChange={(v) => setStatus(String(v))}
        options={[
          { value: '', label: 'Tất cả' },
          { value: 'open', label: withCount('Chưa tiếp nhận', nOpen) },
          { value: 'handling', label: 'Đang xử lý' },
          { value: 'closed', label: 'Đã đóng' },
        ]}
      />
      <Card styles={{ body: { padding: 0 } }}>
        <Table<Complaint>
          rowKey="id"
          loading={list.loading}
          dataSource={list.data?.items ?? []}
          pagination={{ pageSize: 20, showSizeChanger: false }}
          columns={[
            { title: 'Ngày', dataIndex: 'receivedOn', render: (d: string) => fmtDate(d) },
            { title: 'Mục tiêu', dataIndex: 'siteName' },
            { title: 'Người phản ánh', dataIndex: 'reporter' },
            {
              title: 'Nội dung',
              dataIndex: 'content',
              render: (t: string, r) => (
                <div>
                  {t}
                  {r.handlingNote ? (
                    <div>
                      <Typography.Text type="secondary">Xử lý: {r.handlingNote}</Typography.Text>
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
              title: 'Mức độ',
              dataIndex: 'severity',
              render: (s: Complaint['severity']) => (
                <Tag color={SEVERITY_TAG[s].color}>{SEVERITY_TAG[s].label}</Tag>
              ),
            },
            {
              title: 'Trạng thái',
              dataIndex: 'status',
              render: (s: Complaint['status'], r) => (
                <Tag color={r.stale ? 'red' : CASE_STATUS_TAG[s].color}>
                  {r.stale ? 'Quá 24 giờ chưa tiếp nhận' : CASE_STATUS_TAG[s].label}
                </Tag>
              ),
            },
            {
              title: '',
              fixed: 'right',
              render: (_: unknown, r) =>
                !canWrite || r.status === 'closed' ? null : (
                  <Space>
                    {r.status === 'open' ? (
                      <Button size="small" onClick={() => (setAct({ c: r, mode: 'handle' }), setText(''))}>
                        Tiếp nhận
                      </Button>
                    ) : null}
                    <Button
                      size="small"
                      type="primary"
                      onClick={() => (setAct({ c: r, mode: 'close' }), setText(''))}
                    >
                      Đóng
                    </Button>
                  </Space>
                ),
            },
          ]}
        />
      </Card>
      <Modal
        title="Ghi nhận phản ánh"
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
          initialValues={{ receivedOn: dayjs(), severity: 'minor' }}
          onFinish={async (v) => {
            const { error } = await postJson('/api/quality/complaints', {
              ...v,
              receivedOn: v.receivedOn.format('YYYY-MM-DD'),
            });
            if (!error) setCreating(false);
            done(error);
          }}
        >
          <Form.Item name="siteId" label="Mục tiêu" rules={[{ required: true, message: 'Chọn mục tiêu' }]}>
            <SiteSelect />
          </Form.Item>
          <Form.Item name="receivedOn" label="Ngày nhận" rules={[{ required: true }]}>
            <DatePicker format="DD/MM/YYYY" allowClear={false} />
          </Form.Item>
          <Form.Item name="reporter" label="Người phản ánh (phía khách)">
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item name="content" label="Nội dung" rules={[{ required: true, message: 'Nhập nội dung' }]}>
            <Input.TextArea rows={4} maxLength={2000} />
          </Form.Item>
          <Form.Item name="severity" label="Mức độ">
            <Select options={Object.entries(SEVERITY_TAG).map(([value, t]) => ({ value, label: t.label }))} />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title={act?.mode === 'handle' ? 'Tiếp nhận phản ánh' : 'Đóng phản ánh'}
        open={!!act}
        okText="Xác nhận"
        cancelText="Hủy"
        okButtonProps={{ disabled: !text.trim() }}
        onCancel={() => setAct(null)}
        onOk={async () => {
          if (!act) return;
          const body = act.mode === 'handle' ? { note: text.trim() } : { resolution: text.trim() };
          const { error } = await postJson(`/api/quality/complaints/${act.c.id}/${act.mode}`, body);
          setAct(null);
          done(error);
        }}
      >
        <Typography.Paragraph>{act?.c.content}</Typography.Paragraph>
        <Input.TextArea
          rows={3}
          maxLength={1000}
          placeholder={act?.mode === 'handle' ? 'Hướng xử lý' : 'Kết quả xử lý, phản hồi cho khách'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Modal>
    </>
  );
}
