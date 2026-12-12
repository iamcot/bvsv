'use client';

import { FormDrawer } from '../detail-drawer';
import { PlusOutlined } from '@ant-design/icons';
import { CERTIFICATE_CATEGORY_LABEL } from '@bvsv/shared';
import { App, Button, Card, Form, Input, InputNumber, Select, Space, Switch, Table } from 'antd';
import { useState } from 'react';
import { useAuth } from '../auth-provider';
import { postJson, sendJson } from '../../lib/use-api';
import type { CertType } from './types';

/** Danh mục loại chứng chỉ (CCNV, PCCC, CNCH, sơ cấp cứu...) và thời hạn mặc định của từng loại. */
export function TypesTab({ types, reload }: { types: CertType[]; reload: () => void }) {
  const { can } = useAuth();
  const { message } = App.useApp();
  const canWrite = can('people.write');
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();

  async function save() {
    const v = await form.validateFields();
    const { error } = await postJson('/api/certificate-types', {
      code: v.code.trim(),
      name: v.name.trim(),
      category: v.category,
      validityMonths: v.validityMonths ?? null,
    });
    if (error) return void message.error(error);
    message.success('Đã thêm');
    setOpen(false);
    reload();
  }
  async function patch(t: CertType, body: object) {
    const err = await sendJson('PATCH', `/api/certificate-types/${t.id}`, body);
    if (err) return void message.error(err);
    reload();
  }

  return (
    <>
      {canWrite ? (
        <Space style={{ marginBottom: 12 }}>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              form.resetFields();
              setOpen(true);
            }}
          >
            Thêm loại chứng chỉ
          </Button>
        </Space>
      ) : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<CertType>
          rowKey="id"
          size="middle"
          pagination={false}
          dataSource={types}
          columns={[
            { title: 'Mã', dataIndex: 'code' },
            { title: 'Tên', dataIndex: 'name' },
            { title: 'Nhóm', render: (_, t) => CERTIFICATE_CATEGORY_LABEL[t.category] },
            {
              title: 'Thời hạn mặc định',
              render: (_, t) => (t.validityMonths ? `${t.validityMonths} tháng` : 'Không đặt'),
            },
            {
              title: 'Dùng',
              render: (_, t) => (
                <Switch
                  checked={t.isActive}
                  disabled={!canWrite}
                  onChange={(v) => void patch(t, { isActive: v })}
                />
              ),
            },
          ]}
        />
      </Card>
      <FormDrawer
        title="Thêm loại chứng chỉ"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => void save()}
        okText="Lưu"
        cancelText="Hủy"
      >
        <Form form={form} layout="vertical" initialValues={{ category: 'other' }}>
          <Form.Item
            name="code"
            label="Mã"
            rules={[{ required: true, pattern: /^[a-z0-9_]+$/, message: 'Chữ thường, số, gạch dưới' }]}
          >
            <Input maxLength={32} />
          </Form.Item>
          <Form.Item name="name" label="Tên" rules={[{ required: true, message: 'Nhập tên' }]}>
            <Input maxLength={150} />
          </Form.Item>
          <Form.Item name="category" label="Nhóm">
            <Select
              options={Object.entries(CERTIFICATE_CATEGORY_LABEL).map(([value, label]) => ({ value, label }))}
            />
          </Form.Item>
          <Form.Item
            name="validityMonths"
            label="Thời hạn mặc định (tháng)"
            extra="Bỏ trống nếu không thời hạn"
          >
            <InputNumber min={1} max={600} />
          </Form.Item>
        </Form>
      </FormDrawer>
    </>
  );
}
