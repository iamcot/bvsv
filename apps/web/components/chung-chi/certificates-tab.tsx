'use client';

import { FormDrawer } from '../detail-drawer';
import { PlusOutlined } from '@ant-design/icons';
import { CERTIFICATE_STATUS_LABEL } from '@bvsv/shared';
import { App, Button, Card, Form, Input, Popconfirm, Select, Space, Statistic, Table, Tag } from 'antd';
import { useState } from 'react';
import { DateInput } from '../antd-inputs';
import { useAuth } from '../auth-provider';
import { sendJson, postJson, useApi } from '../../lib/use-api';
import { EmployeeSelect } from './employee-select';
import { fmt, STATUS_COLOR, type Cert, type CertType, type Page, type Summary } from './types';

/** Danh sách chứng chỉ; `expiringOnly` là màn theo dõi thời hạn: chỉ chứng chỉ đã hết hạn hoặc còn dưới 90 ngày. */
export function CertificatesTab({
  expiringOnly = false,
  types,
}: {
  expiringOnly?: boolean;
  types: CertType[];
}) {
  const { can } = useAuth();
  const { message } = App.useApp();
  const canWrite = can('people.write');
  const [q, setQ] = useState('');
  const [typeId, setTypeId] = useState<string | undefined>();
  const [status, setStatus] = useState<string | undefined>(expiringOnly ? 'expiring' : undefined);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Cert | 'new' | null>(null);
  const [form] = Form.useForm();

  const qs = new URLSearchParams({ page: String(page), pageSize: '50' });
  if (q.trim()) qs.set('q', q.trim());
  if (typeId) qs.set('typeId', typeId);
  if (status) qs.set('status', status);
  else if (expiringOnly) qs.set('withinDays', '90');
  const list = useApi<Page<Cert>>(`/api/certificates?${qs}`);
  const summary = useApi<Summary>(expiringOnly ? '/api/certificates/summary' : null);

  function open(c: Cert | 'new') {
    setEditing(c);
    form.resetFields();
    if (c !== 'new')
      form.setFieldsValue({
        typeId: c.typeId,
        number: c.number ?? '',
        issuedOn: c.issuedOn ?? '',
        expiresOn: c.expiresOn ?? '',
        issuer: c.issuer ?? '',
        note: c.note ?? '',
      });
  }
  async function save() {
    const v = await form.validateFields();
    const body = {
      typeId: v.typeId,
      number: v.number?.trim() || null,
      issuedOn: v.issuedOn || null,
      expiresOn: v.expiresOn || null,
      issuer: v.issuer?.trim() || null,
      note: v.note?.trim() || null,
    };
    const err =
      editing === 'new'
        ? (await postJson('/api/certificates', { ...body, employeeId: v.employeeId })).error
        : await sendJson('PATCH', `/api/certificates/${(editing as Cert).id}`, body);
    if (err) return void message.error(err);
    message.success('Đã lưu');
    setEditing(null);
    list.reload();
    summary.reload();
  }
  async function remove(c: Cert) {
    const err = await sendJson('DELETE', `/api/certificates/${c.id}`);
    if (err) return void message.error(err);
    list.reload();
    summary.reload();
  }

  const s = summary.data?.total;
  return (
    <>
      {expiringOnly && s ? (
        <Space size={16} wrap style={{ marginBottom: 16 }}>
          {(['expired', 'expiring_30', 'expiring_60', 'expiring_90'] as const).map((k) => (
            <Card key={k} size="small" style={{ minWidth: 150 }}>
              <Statistic title={CERTIFICATE_STATUS_LABEL[k]} value={s[k]} />
            </Card>
          ))}
        </Space>
      ) : null}
      <Space wrap style={{ marginBottom: 12 }}>
        <Input.Search
          allowClear
          placeholder="Tên, mã nhân viên, số chứng chỉ"
          style={{ width: 260 }}
          onSearch={(v) => (setQ(v), setPage(1))}
        />
        <Select
          allowClear
          placeholder="Loại chứng chỉ"
          style={{ width: 220 }}
          value={typeId}
          onChange={(v) => (setTypeId(v), setPage(1))}
          options={types.map((t) => ({ value: t.id, label: t.name }))}
        />
        {!expiringOnly ? (
          <Select
            allowClear
            placeholder="Tình trạng"
            style={{ width: 170 }}
            value={status}
            onChange={(v) => (setStatus(v), setPage(1))}
            options={[
              { value: 'valid', label: 'Còn hạn' },
              { value: 'expiring', label: 'Sắp hết hạn (90 ngày)' },
              { value: 'expired', label: 'Đã hết hạn' },
              { value: 'no_expiry', label: 'Không thời hạn' },
            ]}
          />
        ) : (
          <Select
            allowClear
            placeholder="Mọi mốc"
            style={{ width: 170 }}
            value={status}
            onChange={(v) => (setStatus(v), setPage(1))}
            options={[
              { value: 'expiring', label: 'Sắp hết hạn' },
              { value: 'expired', label: 'Đã hết hạn' },
            ]}
          />
        )}
        {canWrite ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => open('new')}>
            Thêm chứng chỉ
          </Button>
        ) : null}
      </Space>
      {list.error ? <Tag color="red">{list.error}</Tag> : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<Cert>
          rowKey="id"
          size="middle"
          loading={list.loading}
          dataSource={list.data?.items ?? []}
          scroll={{ x: 'max-content' }}
          pagination={{
            current: page,
            pageSize: 50,
            total: list.data?.total ?? 0,
            showSizeChanger: false,
            onChange: setPage,
          }}
          columns={[
            { title: 'Nhân viên', render: (_, c) => <b>{c.employeeName}</b> },
            { title: 'Mã', dataIndex: 'employeeCode' },
            { title: 'Đơn vị', dataIndex: 'orgUnitName' },
            { title: 'Chứng chỉ', dataIndex: 'typeName' },
            { title: 'Số', dataIndex: 'number', render: (v: string | null) => v ?? '–' },
            { title: 'Ngày cấp', render: (_, c) => fmt(c.issuedOn) },
            { title: 'Hết hạn', render: (_, c) => fmt(c.expiresOn) },
            {
              title: 'Tình trạng',
              render: (_, c) => (
                <Tag color={STATUS_COLOR[c.status]}>
                  {CERTIFICATE_STATUS_LABEL[c.status]}
                  {c.daysLeft !== null && c.daysLeft >= 0 && c.status.startsWith('expiring')
                    ? ` (${c.daysLeft} ngày)`
                    : ''}
                </Tag>
              ),
            },
            { title: 'Ghi chú', dataIndex: 'note', render: (v: string | null) => v ?? '' },
            ...(canWrite
              ? [
                  {
                    title: '',
                    fixed: 'right' as const,
                    render: (_: unknown, c: Cert) => (
                      <Space>
                        <Button size="small" onClick={() => open(c)}>
                          Sửa
                        </Button>
                        <Popconfirm
                          title="Xóa chứng chỉ này?"
                          okText="Xóa"
                          cancelText="Hủy"
                          onConfirm={() => void remove(c)}
                        >
                          <Button size="small" danger>
                            Xóa
                          </Button>
                        </Popconfirm>
                      </Space>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Card>
      <FormDrawer
        title={editing === 'new' ? 'Thêm chứng chỉ' : 'Sửa chứng chỉ'}
        open={editing !== null}
        onCancel={() => setEditing(null)}
        onOk={() => void save()}
        okText="Lưu"
        cancelText="Hủy"
      >
        <Form form={form} layout="vertical">
          {editing === 'new' ? (
            <Form.Item
              name="employeeId"
              label="Nhân viên"
              rules={[{ required: true, message: 'Chọn nhân viên' }]}
            >
              <EmployeeSelect />
            </Form.Item>
          ) : (
            <p>
              <b>{(editing as Cert | null)?.employeeName}</b>
            </p>
          )}
          <Form.Item name="typeId" label="Loại chứng chỉ" rules={[{ required: true, message: 'Chọn loại' }]}>
            <Select options={types.filter((t) => t.isActive).map((t) => ({ value: t.id, label: t.name }))} />
          </Form.Item>
          <Form.Item name="number" label="Số chứng chỉ">
            <Input maxLength={64} />
          </Form.Item>
          <Space>
            <Form.Item name="issuedOn" label="Ngày cấp">
              <DateInput value="" onChange={() => undefined} allowClear />
            </Form.Item>
            <Form.Item name="expiresOn" label="Ngày hết hạn" extra="Bỏ trống nếu không thời hạn">
              <DateInput value="" onChange={() => undefined} allowClear />
            </Form.Item>
          </Space>
          <Form.Item name="issuer" label="Nơi cấp">
            <Input maxLength={150} />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea rows={2} maxLength={500} />
          </Form.Item>
        </Form>
      </FormDrawer>
    </>
  );
}
