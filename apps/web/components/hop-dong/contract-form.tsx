'use client';

import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { App, Button, DatePicker, Drawer, Form, Input, InputNumber, Select, Space } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { useApi, postJson } from '../../lib/use-api';
import { vnd } from '../../lib/contracts';
import { CustomerPicker } from '../customer-picker';

type Site = { id: string; code: string; name: string; customerId?: string };
type Branch = { id: string; name: string; customerId: string };
type Unit = { id: string; name: string; kind: string; inScope: boolean; isActive: boolean };
type Svc = {
  id: string;
  code: string;
  name: string;
  hoursPerDay: number;
  schedule: string;
  unitPrice?: number | null;
  isActive: boolean;
};
const SCHEDULE: Record<string, string> = { all_days: 'Mọi ngày', workdays: 'Ngày làm việc' };
const wrapPopup = { popup: { root: { minWidth: 360, maxWidth: 'min(600px, 92vw)' } } };
type Shift = { id: string; name: string };

export type LineValues = {
  siteId: string;
  postId?: string;
  positionName: string;
  serviceTypeId: string;
  shiftTemplateId?: string;
  quantity: number;
  unitPrice: number;
};

export type NewLineApiInput = LineValues;

/** Chọn vị trí gác của mục tiêu đã chọn trong cùng dòng (cần để sinh định biên). */
function PostSelect({ name }: { name: number }) {
  const siteId = Form.useWatch(['lines', name, 'siteId']) as string | undefined;
  const posts = useApi<{ id: string; name: string }[]>(siteId ? `/api/sites/${siteId}/posts` : null);
  return (
    <Select
      allowClear
      placeholder="Vị trí gác (để sinh định biên)"
      style={{ width: 200 }}
      disabled={!siteId}
      options={(posts.data ?? []).map((p) => ({ value: p.id, label: p.name }))}
    />
  );
}

/** Nhập các dòng dịch vụ (vị trí, số lượng, ca, đơn giá). Dùng cho hợp đồng mới và phụ lục. */
export function LineFields({ customerId }: { customerId?: string }) {
  const sites = useApi<{ items: Site[] }>(
    customerId ? `/api/sites?pageSize=100&isActive=true&customerId=${customerId}` : null,
  );
  const types = useApi<Svc[]>('/api/service-types');
  const shifts = useApi<Shift[]>('/api/shift-templates');
  const form = Form.useFormInstance();
  /** Chọn loại dịch vụ thì điền sẵn đơn giá gợi ý nếu dòng chưa có giá (vẫn sửa được). */
  function suggestPrice(row: number, typeId: string) {
    const price = (types.data ?? []).find((t) => t.id === typeId)?.unitPrice;
    if (price == null || form.getFieldValue(['lines', row, 'unitPrice']) != null) return;
    form.setFieldValue(['lines', row, 'unitPrice'], price);
  }
  return (
    <Form.List name="lines">
      {(fields, { add, remove }) => (
        <>
          {fields.map((f) => (
            <Space key={f.key} align="start" wrap style={{ display: 'flex', marginBottom: 8 }}>
              <Form.Item name={[f.name, 'siteId']} rules={[{ required: true, message: 'Chọn mục tiêu' }]}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="Mục tiêu"
                  style={{ width: 240 }}
                  popupMatchSelectWidth={false}
                  styles={wrapPopup}
                  optionRender={(o) => <div className="whitespace-normal leading-snug">{o.label}</div>}
                  options={(sites.data?.items ?? []).map((s) => ({
                    value: s.id,
                    label: `${s.code} · ${s.name}`,
                  }))}
                />
              </Form.Item>
              <Form.Item name={[f.name, 'postId']}>
                <PostSelect name={f.name} />
              </Form.Item>
              <Form.Item name={[f.name, 'positionName']} rules={[{ required: true, message: 'Nhập vị trí' }]}>
                <Input placeholder="Vị trí (vd. Bảo vệ cổng)" style={{ width: 180 }} />
              </Form.Item>
              <Form.Item name={[f.name, 'serviceTypeId']} rules={[{ required: true, message: 'Chọn loại' }]}>
                <Select
                  showSearch
                  optionFilterProp="search"
                  placeholder="Loại dịch vụ"
                  style={{ width: 240 }}
                  popupMatchSelectWidth={false}
                  styles={wrapPopup}
                  optionLabelProp="short"
                  onChange={(v: string) => suggestPrice(f.name, v)}
                  optionRender={(o) => {
                    const t = (o.data as { t: Svc }).t;
                    return (
                      <div className="whitespace-normal leading-snug">
                        <div className="font-medium">{t.name}</div>
                        <div className="text-[12px] text-muted">
                          {t.code} · {t.hoursPerDay}h/ngày · {SCHEDULE[t.schedule] ?? t.schedule}
                          {t.unitPrice != null ? ` · ${vnd(t.unitPrice)}` : ''}
                        </div>
                      </div>
                    );
                  }}
                  options={(types.data ?? [])
                    .filter((t) => t.isActive)
                    .map((t) => ({
                      value: t.id,
                      short: t.code,
                      search: `${t.code} ${t.name}`,
                      t,
                    }))}
                />
              </Form.Item>
              <Form.Item name={[f.name, 'shiftTemplateId']}>
                <Select
                  allowClear
                  placeholder="Ca"
                  style={{ width: 130 }}
                  options={(shifts.data ?? []).map((s) => ({ value: s.id, label: s.name }))}
                />
              </Form.Item>
              <Form.Item name={[f.name, 'quantity']} rules={[{ required: true, message: 'Số lượng' }]}>
                <InputNumber min={1} placeholder="SL" style={{ width: 80 }} />
              </Form.Item>
              <Form.Item name={[f.name, 'unitPrice']} rules={[{ required: true, message: 'Đơn giá' }]}>
                <InputNumber<number>
                  min={0}
                  placeholder="Đơn giá/tháng"
                  style={{ width: 150 }}
                  formatter={(v) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                  parser={(v) => Number((v ?? '').replace(/\./g, ''))}
                />
              </Form.Item>
              <MinusCircleOutlined onClick={() => remove(f.name)} style={{ marginTop: 8 }} />
            </Space>
          ))}
          <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({ quantity: 1 })}>
            Thêm dòng dịch vụ
          </Button>
        </>
      )}
    </Form.List>
  );
}

type FormValues = {
  number: string;
  customerId: string;
  customerBranchId?: string;
  orgUnitId: string;
  signedOn?: Dayjs;
  period: [Dayjs, Dayjs];
  vatPercent: number;
  note?: string;
  lines?: LineValues[];
};

/** Ngăn kéo tạo hợp đồng mới (nháp hoặc hiệu lực). */
export function ContractDrawer({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<FormValues>();
  const [saving, setSaving] = useState(false);
  const customerId = Form.useWatch('customerId', form);
  const branches = useApi<Branch[]>(customerId ? `/api/customer-branches?customerId=${customerId}` : null);
  const units = useApi<Unit[]>('/api/org-units');

  async function submit(status: 'draft' | 'active') {
    const v = await form.validateFields();
    setSaving(true);
    const { data, error } = await postJson<{ id: string }>('/api/contracts', {
      number: v.number,
      customerId: v.customerId,
      customerBranchId: v.customerBranchId ?? null,
      orgUnitId: v.orgUnitId,
      signedOn: v.signedOn ? v.signedOn.format('YYYY-MM-DD') : null,
      startDate: v.period[0].format('YYYY-MM-DD'),
      endDate: v.period[1].format('YYYY-MM-DD'),
      vatPercent: v.vatPercent,
      note: v.note || null,
      status,
      lines: (v.lines ?? []).map((l) => ({
        ...l,
        postId: l.postId ?? null,
        shiftTemplateId: l.shiftTemplateId ?? null,
      })),
    });
    setSaving(false);
    if (error || !data) return void message.error(error ?? 'Không lưu được');
    message.success('Đã tạo hợp đồng');
    form.resetFields();
    onSaved(data.id);
  }

  return (
    <Drawer
      title="Thêm hợp đồng"
      size={880}
      open={open}
      onClose={onClose}
      destroyOnHidden
      extra={
        <Space>
          <Button loading={saving} onClick={() => void submit('draft')}>
            Lưu nháp
          </Button>
          <Button type="primary" loading={saving} onClick={() => void submit('active')}>
            Lưu và kích hoạt
          </Button>
        </Space>
      }
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ vatPercent: 8, period: [dayjs(), dayjs().add(1, 'year')] }}
      >
        <Space wrap align="start">
          <Form.Item
            name="number"
            label="Số hợp đồng"
            rules={[{ required: true, message: 'Nhập số hợp đồng' }]}
          >
            <Input style={{ width: 200 }} />
          </Form.Item>
          <Form.Item
            name="customerId"
            label="Khách hàng"
            rules={[{ required: true, message: 'Chọn khách hàng' }]}
          >
            <CustomerPicker
              allowClear={false}
              style={{ width: 320 }}
              onChange={() => form.setFieldsValue({ customerBranchId: undefined, lines: [] })}
            />
          </Form.Item>
          <Form.Item name="customerBranchId" label="Chi nhánh khách hàng (nếu ký riêng)">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              style={{ width: 280 }}
              popupMatchSelectWidth={false}
              styles={{ popup: { root: { minWidth: 320, maxWidth: 'min(560px, 92vw)' } } }}
              optionRender={(o) => <div className="whitespace-normal leading-snug">{o.label}</div>}
              placeholder={customerId ? 'Chọn nếu hợp đồng ký riêng' : 'Chọn khách hàng trước'}
              options={(branches.data ?? []).map((b) => ({ value: b.id, label: b.name }))}
            />
          </Form.Item>
        </Space>
        <Space wrap align="start">
          <Form.Item
            name="orgUnitId"
            label="Chi nhánh phụ trách"
            rules={[{ required: true, message: 'Chọn chi nhánh' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              style={{ width: 280 }}
              popupMatchSelectWidth={false}
              styles={{ popup: { root: { minWidth: 320, maxWidth: 'min(560px, 92vw)' } } }}
              optionRender={(o) => <div className="whitespace-normal leading-snug">{o.label}</div>}
              options={(units.data ?? [])
                .filter((u) => u.kind === 'branch' && u.inScope && u.isActive)
                .map((u) => ({ value: u.id, label: u.name }))}
            />
          </Form.Item>
          <Form.Item name="period" label="Thời hạn" rules={[{ required: true, message: 'Chọn thời hạn' }]}>
            <DatePicker.RangePicker format="DD/MM/YYYY" />
          </Form.Item>
          <Form.Item name="signedOn" label="Ngày ký">
            <DatePicker format="DD/MM/YYYY" />
          </Form.Item>
          <Form.Item name="vatPercent" label="VAT (%)">
            <InputNumber min={0} max={100} style={{ width: 90 }} />
          </Form.Item>
        </Space>
        <Form.Item name="note" label="Ghi chú">
          <Input.TextArea rows={2} />
        </Form.Item>
        <Form.Item label="Dịch vụ (đơn giá theo tháng, chưa VAT)">
          <LineFields customerId={customerId} />
        </Form.Item>
      </Form>
    </Drawer>
  );
}
