'use client';

import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Tooltip,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useMemo, useState } from 'react';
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
  isActive: boolean;
  kind?: string;
};
const SCHEDULE: Record<string, string> = { all_days: 'Mọi ngày', workdays: 'Ngày làm việc' };
const wrapPopup = { popup: { root: { minWidth: 360, maxWidth: 'min(600px, 92vw)' } } };

export type LineValues = {
  siteId: string;
  postId?: string;
  positionName: string;
  serviceTypeId: string;
  shiftTemplateId?: string;
  quantity: number;
  unitPrice: number;
  fullByContract?: boolean;
};

export type NewLineApiInput = LineValues;

/** Nhập các dòng dịch vụ (vị trí, số lượng, đơn giá; ca do Định biên quyết định, không chọn ở hợp đồng). Dùng cho hợp đồng mới và phụ lục. */
export function LineFields({ customerId }: { customerId?: string }) {
  const sites = useApi<{ items: Site[] }>(
    customerId ? `/api/sites?pageSize=100&isActive=true&customerId=${customerId}` : null,
  );
  const types = useApi<Svc[]>('/api/service-types');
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
              <Form.Item name={[f.name, 'serviceTypeId']} rules={[{ required: true, message: 'Chọn loại' }]}>
                <Select
                  showSearch
                  optionFilterProp="search"
                  placeholder="Vị trí (chọn từ danh mục)"
                  style={{ width: 300 }}
                  popupMatchSelectWidth={false}
                  styles={wrapPopup}
                  optionLabelProp="short"
                  optionRender={(o) => {
                    const t = (o.data as { t: Svc }).t;
                    return (
                      <div className="whitespace-normal leading-snug">
                        <div className="font-medium">{t.name}</div>
                        <div className="text-[12px] text-muted">
                          {t.code} · {t.hoursPerDay}h/ngày · {SCHEDULE[t.schedule] ?? t.schedule}
                        </div>
                      </div>
                    );
                  }}
                  options={(types.data ?? [])
                    .filter((t) => t.isActive && t.kind !== 'group')
                    .map((t) => ({
                      value: t.id,
                      short: t.name,
                      search: `${t.code} ${t.name}`,
                      t,
                    }))}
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
              <Tooltip title="Nghiệm thu tính đủ giờ theo hợp đồng, không cần xếp ca">
                <Form.Item name={[f.name, 'fullByContract']} valuePropName="checked">
                  <Checkbox>Tính đủ, không cần ca</Checkbox>
                </Form.Item>
              </Tooltip>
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
  serviceGroupId?: string;
  note?: string;
  lines?: LineValues[];
};

const DRAFT_KEY = 'bvsv.contract-form-draft.v1';

/** Nội dung đang nhập dở được giữ trong localStorage: chỉ xóa khi lưu thành công hoặc người dùng bấm bỏ nháp. */
export function hasContractFormDraft(): boolean {
  try {
    return !!window.localStorage.getItem(DRAFT_KEY);
  } catch {
    return false;
  }
}
function clearContractFormDraft() {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* bỏ qua: trình duyệt chặn localStorage */
  }
}
function saveContractFormDraft(v: Partial<FormValues>) {
  try {
    window.localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        ...v,
        signedOn: v.signedOn ? v.signedOn.format('YYYY-MM-DD') : undefined,
        period: v.period?.map((d) => (d ? d.format('YYYY-MM-DD') : null)),
      }),
    );
  } catch {
    /* bỏ qua */
  }
}
function loadContractFormDraft(): Partial<FormValues> | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as Record<string, unknown> & { signedOn?: string; period?: (string | null)[] };
    const period =
      j.period && j.period[0] && j.period[1]
        ? ([dayjs(j.period[0]), dayjs(j.period[1])] as [Dayjs, Dayjs])
        : undefined;
    return { ...j, signedOn: j.signedOn ? dayjs(j.signedOn) : undefined, period } as Partial<FormValues>;
  } catch {
    return null;
  }
}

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
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<FormValues>();
  const [saving, setSaving] = useState(false);
  // Khôi phục nội dung nhập dở mỗi lần mở ngăn kéo (Form được dựng lại vì destroyOnHidden).
  const restored = useMemo(() => (open ? loadContractFormDraft() : null), [open]);
  const initial = useMemo(
    () => ({ vatPercent: 8, period: [dayjs(), dayjs().add(1, 'year')], ...restored }),
    [restored],
  );
  const customerId = Form.useWatch('customerId', form);
  const watchedLines = Form.useWatch('lines', form);
  const watchedVat = Form.useWatch('vatPercent', form);
  const exVat = (watchedLines ?? []).reduce((n, l) => n + (l?.quantity ?? 0) * (l?.unitPrice ?? 0), 0);
  const vat = Math.round((exVat * (watchedVat ?? 0)) / 100);
  const branches = useApi<Branch[]>(customerId ? `/api/customer-branches?customerId=${customerId}` : null);
  const units = useApi<Unit[]>('/api/org-units');
  const groups = useApi<Svc[]>('/api/service-types');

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
      serviceGroupId: v.serviceGroupId ?? undefined,
      note: v.note || null,
      status,
      lines: (v.lines ?? []).map((l) => ({
        ...l,
        postId: l.postId ?? null,
        shiftTemplateId: l.shiftTemplateId ?? null,
        fullByContract: !!l.fullByContract,
      })),
    });
    setSaving(false);
    if (error || !data) return void message.error(error ?? 'Không lưu được');
    message.success('Đã tạo hợp đồng');
    clearContractFormDraft();
    form.resetFields();
    onSaved(data.id);
  }

  function discard() {
    modal.confirm({
      title: 'Bỏ nội dung đang nhập?',
      content: 'Xóa toàn bộ thông tin đã nhập trong form này. Không hoàn tác được.',
      okText: 'Bỏ nháp',
      okButtonProps: { danger: true },
      cancelText: 'Giữ lại',
      onOk: () => {
        clearContractFormDraft();
        form.resetFields();
        onClose();
      },
    });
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
          <Button danger onClick={discard}>
            Bỏ nháp
          </Button>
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
        initialValues={initial}
        onValuesChange={(_, all) => saveContractFormDraft(all)}
      >
        {restored ? (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 12 }}
            message="Đã khôi phục nội dung bạn nhập dở. Nội dung được giữ cho tới khi lưu thành công hoặc bấm “Bỏ nháp”."
          />
        ) : null}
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
          <Form.Item name="serviceGroupId" label="Dịch vụ">
            <Select
              style={{ width: 200 }}
              placeholder="Mặc định: Bảo vệ"
              allowClear
              options={(groups.data ?? [])
                .filter((t) => t.isActive && t.kind === 'group')
                .map((t) => ({ value: t.id, label: t.name }))}
            />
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
        <div className="mb-2 flex flex-wrap justify-end gap-x-6 gap-y-1 text-sm">
          <span>
            Chưa VAT/tháng: <b>{vnd(exVat)}</b>
          </span>
          <span>
            VAT ({watchedVat ?? 0}%): <b>{vnd(vat)}</b>
          </span>
          <span>
            Gồm VAT/tháng: <b>{vnd(exVat + vat)}</b>
          </span>
        </div>
      </Form>
    </Drawer>
  );
}
