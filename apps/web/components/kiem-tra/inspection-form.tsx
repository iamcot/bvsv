'use client';

import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import {
  App,
  Button,
  DatePicker,
  Divider,
  Drawer,
  Form,
  Input,
  Radio,
  Select,
  Space,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { postJson, useApi } from '../../lib/use-api';
import { SEVERITY_TAG } from '../../lib/inspection';
import { PhotoField } from './photo-field';

type Criterion = { key: string; label: string; weight: number };
type Values = {
  siteId: string;
  inspectDate: Dayjs;
  kind: 'scheduled' | 'surprise';
  note?: string;
  items: Record<string, { passed: 'yes' | 'no' | 'na'; note?: string; photoKey?: string }>;
  violations?: {
    description: string;
    severity: 'minor' | 'major' | 'critical';
    photoKey?: string;
    dueDate?: Dayjs;
  }[];
};

/** Lập phiếu kiểm tra mục tiêu: chấm từng tiêu chí (đạt/không đạt/không áp dụng), ảnh, lỗi cần khắc phục. */
export function InspectionDrawer({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const [saving, setSaving] = useState(false);
  const criteria = useApi<Criterion[]>(open ? '/api/inspections/criteria' : null);
  const sites = useApi<{ items: { id: string; code: string; name: string }[] }>(
    open ? '/api/sites?pageSize=200&isActive=true' : null,
  );

  const submit = async (v: Values) => {
    setSaving(true);
    const { error } = await postJson('/api/inspections', {
      siteId: v.siteId,
      inspectDate: v.inspectDate.format('YYYY-MM-DD'),
      kind: v.kind,
      note: v.note || undefined,
      items: (criteria.data ?? []).map((c) => {
        const i = v.items?.[c.key];
        return {
          criterionKey: c.key,
          passed: i?.passed === 'no' ? false : i?.passed === 'na' ? null : true,
          note: i?.note || undefined,
          photoKey: i?.photoKey,
        };
      }),
      violations: (v.violations ?? []).map((x) => ({
        description: x.description,
        severity: x.severity ?? 'minor',
        photoKey: x.photoKey,
        dueDate: x.dueDate?.format('YYYY-MM-DD'),
      })),
    });
    setSaving(false);
    if (error) return void message.error(error);
    message.success('Đã lưu phiếu kiểm tra');
    form.resetFields();
    onSaved();
    onClose();
  };

  return (
    <Drawer
      title="Lập phiếu kiểm tra mục tiêu"
      open={open}
      onClose={onClose}
      size="large"
      destroyOnHidden
      extra={
        <Button type="primary" loading={saving} onClick={() => form.submit()}>
          Lưu phiếu
        </Button>
      }
    >
      <Form<Values>
        form={form}
        layout="vertical"
        onFinish={(v) => void submit(v)}
        initialValues={{ kind: 'surprise', inspectDate: dayjs() }}
      >
        <Space wrap align="start">
          <Form.Item name="siteId" label="Mục tiêu" rules={[{ required: true, message: 'Chọn mục tiêu' }]}>
            <Select
              showSearch
              optionFilterProp="label"
              style={{ width: 280 }}
              placeholder="Chọn mục tiêu"
              options={(sites.data?.items ?? []).map((s) => ({
                value: s.id,
                label: `${s.name} (${s.code})`,
              }))}
            />
          </Form.Item>
          <Form.Item name="inspectDate" label="Ngày kiểm tra" rules={[{ required: true }]}>
            <DatePicker format="DD/MM/YYYY" allowClear={false} />
          </Form.Item>
          <Form.Item name="kind" label="Hình thức">
            <Radio.Group
              optionType="button"
              options={[
                { value: 'surprise', label: 'Đột xuất' },
                { value: 'scheduled', label: 'Định kỳ' },
              ]}
            />
          </Form.Item>
        </Space>
        <Divider titlePlacement="start">Chấm theo tiêu chí</Divider>
        {(criteria.data ?? []).map((c) => (
          <div key={c.key} style={{ marginBottom: 12 }}>
            <Typography.Text strong>
              {c.label} <Typography.Text type="secondary">({c.weight} điểm)</Typography.Text>
            </Typography.Text>
            <Space wrap style={{ display: 'flex', marginTop: 4 }}>
              <Form.Item name={['items', c.key, 'passed']} initialValue="yes" noStyle>
                <Radio.Group
                  optionType="button"
                  size="small"
                  options={[
                    { value: 'yes', label: 'Đạt' },
                    { value: 'no', label: 'Không đạt' },
                    { value: 'na', label: 'Không áp dụng' },
                  ]}
                />
              </Form.Item>
              <Form.Item name={['items', c.key, 'note']} noStyle>
                <Input size="small" placeholder="Ghi chú" style={{ width: 240 }} maxLength={500} />
              </Form.Item>
              <Form.Item name={['items', c.key, 'photoKey']} noStyle>
                <PhotoField />
              </Form.Item>
            </Space>
          </div>
        ))}
        <Divider titlePlacement="start">Lỗi cần khắc phục</Divider>
        <Form.List name="violations">
          {(fields, { add, remove }) => (
            <>
              {fields.map((f) => (
                <Space key={f.key} align="start" wrap style={{ display: 'flex', marginBottom: 8 }}>
                  <Form.Item
                    name={[f.name, 'description']}
                    rules={[{ required: true, message: 'Mô tả lỗi' }]}
                  >
                    <Input placeholder="Mô tả lỗi" style={{ width: 260 }} maxLength={1000} />
                  </Form.Item>
                  <Form.Item name={[f.name, 'severity']} initialValue="minor">
                    <Select
                      style={{ width: 150 }}
                      options={Object.entries(SEVERITY_TAG).map(([value, t]) => ({ value, label: t.label }))}
                    />
                  </Form.Item>
                  <Form.Item name={[f.name, 'dueDate']}>
                    <DatePicker format="DD/MM/YYYY" placeholder="Hạn khắc phục" />
                  </Form.Item>
                  <Form.Item name={[f.name, 'photoKey']}>
                    <PhotoField />
                  </Form.Item>
                  <MinusCircleOutlined onClick={() => remove(f.name)} />
                </Space>
              ))}
              <Button type="dashed" icon={<PlusOutlined />} onClick={() => add()}>
                Thêm lỗi
              </Button>
            </>
          )}
        </Form.List>
        <Form.Item name="note" label="Nhận xét chung" style={{ marginTop: 16 }}>
          <Input.TextArea rows={3} maxLength={1000} />
        </Form.Item>
      </Form>
    </Drawer>
  );
}
