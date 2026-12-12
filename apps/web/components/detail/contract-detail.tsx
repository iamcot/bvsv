'use client';

import {
  App,
  Alert,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '../auth-provider';
import { ContractDocuments } from '../hop-dong/contract-documents';
import { LineFields, type LineValues } from '../hop-dong/contract-form';
import { STATUS_TAG, fmtDate, vnd, type ContractValue } from '../../lib/contracts';
import { postJson, sendJson, useApi } from '../../lib/use-api';

type Line = {
  id: string;
  site: { id: string; code: string; name: string };
  positionName: string;
  serviceType: { name: string; hoursPerDay: number };
  quantity: number;
  unitPrice: number;
  fromDate: string;
  toDate: string | null;
  closedFrom: string | null;
  activeOnAsOf: boolean;
};
type Amendment = {
  id: string;
  number: string;
  kind: string;
  kindLabel: string;
  effectiveFrom: string;
  signedOn: string | null;
  newEndDate: string | null;
  note: string | null;
};
type Detail = {
  id: string;
  number: string;
  status: string;
  displayStatus: string;
  daysLeft: number;
  startDate: string;
  endDate: string;
  signedOn: string | null;
  vatPercent: string | number;
  note: string | null;
  asOf: string;
  customer: { id: string; name: string };
  customerBranch: { id: string; name: string } | null;
  orgUnit: { id: string; name: string };
  owner: { fullName: string } | null;
  value: ContractValue;
  lines: Line[];
  amendments: Amendment[];
};

const KINDS = [
  { value: 'extend', label: 'Gia hạn' },
  { value: 'change_quantity', label: 'Đổi số lượng' },
  { value: 'change_price', label: 'Đổi đơn giá' },
  { value: 'add_site', label: 'Thêm mục tiêu' },
  { value: 'remove_site', label: 'Bớt mục tiêu' },
];

type AmendValues = {
  number: string;
  kind: string;
  effectiveFrom: Dayjs;
  signedOn?: Dayjs;
  newEndDate?: Dayjs;
  note?: string;
  closeLineIds?: string[];
  lines?: LineValues[];
};

function AmendmentModal({
  detail,
  open,
  onClose,
  onSaved,
}: {
  detail: Detail;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<AmendValues>();
  const [saving, setSaving] = useState(false);
  const kind = Form.useWatch('kind', form);
  const openLines = detail.lines.filter((l) => !l.closedFrom);

  async function ok() {
    const v = await form.validateFields();
    setSaving(true);
    const { error } = await postJson(`/api/contracts/${detail.id}/amendments`, {
      number: v.number,
      kind: v.kind,
      effectiveFrom: v.effectiveFrom.format('YYYY-MM-DD'),
      signedOn: v.signedOn ? v.signedOn.format('YYYY-MM-DD') : null,
      newEndDate: v.kind === 'extend' && v.newEndDate ? v.newEndDate.format('YYYY-MM-DD') : null,
      note: v.note || null,
      closeLineIds: v.closeLineIds ?? [],
      newLines: (v.lines ?? []).map((l) => ({
        ...l,
        postId: l.postId ?? null,
        shiftTemplateId: l.shiftTemplateId ?? null,
      })),
    });
    setSaving(false);
    if (error) return void message.error(error);
    message.success('Đã ghi phụ lục');
    form.resetFields();
    onSaved();
  }

  return (
    <Modal
      title="Thêm phụ lục"
      open={open}
      onCancel={onClose}
      onOk={() => void ok()}
      confirmLoading={saving}
      width={900}
      okText="Ghi phụ lục"
      cancelText="Hủy"
      destroyOnHidden
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 12 }}
        message="Phụ lục không sửa đè dòng cũ: dòng cũ đóng từ ngày hiệu lực, dòng mới có hiệu lực từ ngày đó."
      />
      <Form form={form} layout="vertical" initialValues={{ kind: 'extend', effectiveFrom: dayjs() }}>
        <Space wrap align="start">
          <Form.Item
            name="number"
            label="Số phụ lục"
            rules={[{ required: true, message: 'Nhập số phụ lục' }]}
          >
            <Input style={{ width: 180 }} />
          </Form.Item>
          <Form.Item name="kind" label="Loại">
            <Select options={KINDS} style={{ width: 180 }} />
          </Form.Item>
          <Form.Item name="effectiveFrom" label="Hiệu lực từ" rules={[{ required: true }]}>
            <DatePicker format="DD/MM/YYYY" />
          </Form.Item>
          <Form.Item name="signedOn" label="Ngày ký">
            <DatePicker format="DD/MM/YYYY" />
          </Form.Item>
          {kind === 'extend' ? (
            <Form.Item
              name="newEndDate"
              label="Hết hạn mới"
              rules={[{ required: true, message: 'Chọn ngày hết hạn mới' }]}
            >
              <DatePicker format="DD/MM/YYYY" />
            </Form.Item>
          ) : null}
        </Space>
        {kind && kind !== 'extend' ? (
          <Form.Item name="closeLineIds" label="Dòng cũ đóng lại">
            <Select
              mode="multiple"
              options={openLines.map((l) => ({
                value: l.id,
                label: `${l.site.code} · ${l.positionName} · ${l.quantity} × ${vnd(l.unitPrice)}`,
              }))}
            />
          </Form.Item>
        ) : null}
        {kind && kind !== 'extend' && kind !== 'remove_site' ? (
          <Form.Item label="Dòng mới">
            <LineFields customerId={detail.customer.id} />
          </Form.Item>
        ) : null}
        <Form.Item name="note" label="Ghi chú">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

type StaffRow = {
  lineId: string;
  site: { code: string; name: string };
  post: { name: string } | null;
  shift: { name: string } | null;
  positionName: string;
  required: number;
  rostered: number | null;
  diff: number | null;
  state: 'synced' | 'not_synced' | 'no_post' | 'no_shift';
};
const STATE_TAG: Record<StaffRow['state'], { label: string; color: string }> = {
  synced: { label: 'Đã sinh định biên', color: 'green' },
  not_synced: { label: 'Chưa sinh (trùng hoặc chưa đồng bộ)', color: 'orange' },
  no_post: { label: 'Chưa chọn vị trí gác', color: 'red' },
  no_shift: { label: 'Chưa chọn mẫu ca', color: 'red' },
};

function StaffingTab({ id, canWrite }: { id: string; canWrite: boolean }) {
  const { message } = App.useApp();
  const [day, setDay] = useState<Dayjs>(dayjs());
  const st = useApi<{ rows: StaffRow[] }>(`/api/contracts/${id}/staffing?date=${day.format('YYYY-MM-DD')}`);
  async function sync() {
    const { data, error } = await postJson<{
      created: number;
      updated: number;
      removed: number;
      skipped: unknown[];
    }>(`/api/contracts/${id}/sync-requirements`, {});
    if (error || !data) return void message.error(error ?? 'Không đồng bộ được');
    message.success(
      `Đã đồng bộ: thêm ${data.created}, cập nhật ${data.updated}, xóa ${data.removed}, bỏ qua ${data.skipped.length}`,
    );
    st.reload();
  }
  return (
    <>
      <Space style={{ marginBottom: 12 }} wrap>
        <DatePicker allowClear={false} format="DD/MM/YYYY" value={day} onChange={(v) => v && setDay(v)} />
        {canWrite ? <Button onClick={() => void sync()}>Đồng bộ định biên từ hợp đồng</Button> : null}
      </Space>
      {st.error ? <Alert type="error" showIcon message={st.error} style={{ marginBottom: 12 }} /> : null}
      <Table<StaffRow>
        rowKey="lineId"
        size="small"
        pagination={false}
        loading={st.loading}
        dataSource={st.data?.rows ?? []}
        columns={[
          { title: 'Mục tiêu', render: (_, r) => `${r.site.code} · ${r.site.name}` },
          { title: 'Vị trí', render: (_, r) => r.post?.name ?? r.positionName },
          { title: 'Ca', render: (_, r) => r.shift?.name ?? '—' },
          { title: 'Định biên HĐ', dataIndex: 'required', align: 'right' },
          { title: 'Đã xếp ca', align: 'right', render: (_, r) => r.rostered ?? '—' },
          {
            title: 'Chênh',
            align: 'right',
            render: (_, r) =>
              r.diff == null ? (
                '—'
              ) : (
                <span style={{ color: r.diff < 0 ? '#cf1322' : undefined }}>
                  {r.diff > 0 ? `+${r.diff}` : r.diff}
                </span>
              ),
          },
          {
            title: 'Trạng thái',
            render: (_, r) => <Tag color={STATE_TAG[r.state].color}>{STATE_TAG[r.state].label}</Tag>,
          },
        ]}
      />
    </>
  );
}

export function ContractDetail({ id, onGone }: { id: string; onGone?: () => void }) {
  const router = useRouter();
  const { can } = useAuth();
  const { message } = App.useApp();
  const [asOf, setAsOf] = useState<Dayjs>(dayjs());
  const [amend, setAmend] = useState(false);
  const d = useApi<Detail>(`/api/contracts/${id}?asOf=${asOf.format('YYYY-MM-DD')}`);
  const c = d.data;
  const canWrite = can('contracts.write');

  async function setStatus(status: string) {
    const err = await sendJson('PATCH', `/api/contracts/${id}`, { status });
    if (err) return void message.error(err);
    message.success('Đã cập nhật trạng thái');
    d.reload();
  }
  async function remove() {
    const err = await sendJson('DELETE', `/api/contracts/${id}`);
    if (err) return void message.error(err);
    if (onGone) onGone();
    else router.push('/quan-tri/hop-dong');
  }

  if (d.error) return <Alert type="error" showIcon message={d.error} />;
  if (!c) return <Typography.Text>Đang tải…</Typography.Text>;
  const tag = STATUS_TAG[c.displayStatus] ?? { label: c.displayStatus, color: 'default' };

  return (
    <>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 16 }} wrap>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Hợp đồng {c.number} <Tag color={tag.color}>{tag.label}</Tag>
        </Typography.Title>
        {canWrite ? (
          <Space>
            {c.status === 'draft' ? (
              <>
                <Button type="primary" onClick={() => void setStatus('active')}>
                  Kích hoạt
                </Button>
                <Popconfirm title="Xóa hợp đồng nháp này?" onConfirm={() => void remove()}>
                  <Button danger>Xóa</Button>
                </Popconfirm>
              </>
            ) : null}
            {c.status === 'active' ? (
              <>
                <Button onClick={() => setAmend(true)}>Thêm phụ lục</Button>
                <Popconfirm title="Thanh lý hợp đồng?" onConfirm={() => void setStatus('terminated')}>
                  <Button danger>Thanh lý</Button>
                </Popconfirm>
              </>
            ) : null}
          </Space>
        ) : null}
      </Space>
      <Card style={{ marginBottom: 16 }}>
        <Descriptions column={{ xs: 1, md: 2, xl: 3 }} size="small">
          <Descriptions.Item label="Khách hàng">{c.customer.name}</Descriptions.Item>
          <Descriptions.Item label="Chi nhánh khách hàng">
            {c.customerBranch?.name ?? 'Cả khách hàng'}
          </Descriptions.Item>
          <Descriptions.Item label="Chi nhánh phụ trách">{c.orgUnit.name}</Descriptions.Item>
          <Descriptions.Item label="Thời hạn">
            {fmtDate(c.startDate)} – {fmtDate(c.endDate)}
            {c.displayStatus === 'expiring' ? ` (còn ${c.daysLeft} ngày)` : ''}
          </Descriptions.Item>
          <Descriptions.Item label="Ngày ký">{fmtDate(c.signedOn)}</Descriptions.Item>
          <Descriptions.Item label="Người phụ trách">{c.owner?.fullName ?? '—'}</Descriptions.Item>
          <Descriptions.Item label="VAT">{Number(c.vatPercent)}%</Descriptions.Item>
          <Descriptions.Item label="Ghi chú">{c.note ?? '—'}</Descriptions.Item>
        </Descriptions>
      </Card>
      <Card
        size="small"
        style={{ marginBottom: 16 }}
        title="Giá trị tại ngày"
        extra={
          <DatePicker allowClear={false} format="DD/MM/YYYY" value={asOf} onChange={(v) => v && setAsOf(v)} />
        }
      >
        <Descriptions column={{ xs: 1, md: 3 }} size="small">
          <Descriptions.Item label="Số vị trí">{c.value.quantity}</Descriptions.Item>
          <Descriptions.Item label="Chưa VAT / tháng">{vnd(c.value.monthlyExVat)}</Descriptions.Item>
          <Descriptions.Item label="VAT">{vnd(c.value.monthlyVat)}</Descriptions.Item>
          <Descriptions.Item label="Gồm VAT / tháng">
            <b>{vnd(c.value.monthlyTotal)}</b>
          </Descriptions.Item>
        </Descriptions>
      </Card>
      <Tabs
        items={[
          {
            key: 'lines',
            label: `Dịch vụ (${c.lines.length})`,
            children: (
              <Table<Line>
                rowKey="id"
                size="small"
                pagination={false}
                dataSource={c.lines}
                rowClassName={(l) => (l.activeOnAsOf ? '' : 'ant-table-row-disabled')}
                columns={[
                  { title: 'Mục tiêu', render: (_, l) => `${l.site.code} · ${l.site.name}` },
                  { title: 'Vị trí', dataIndex: 'positionName' },
                  {
                    title: 'Loại',
                    render: (_, l) => `${l.serviceType.name} (${l.serviceType.hoursPerDay}h)`,
                  },
                  { title: 'SL', dataIndex: 'quantity', align: 'right' },
                  { title: 'Đơn giá/tháng', align: 'right', render: (_, l) => vnd(l.unitPrice) },
                  {
                    title: 'Thành tiền/tháng',
                    align: 'right',
                    render: (_, l) => vnd(l.quantity * l.unitPrice),
                  },
                  {
                    title: 'Hiệu lực',
                    render: (_, l) => `${fmtDate(l.fromDate)} – ${fmtDate(l.closedFrom ?? l.toDate)}`,
                  },
                  {
                    title: '',
                    fixed: 'right',
                    render: (_, l) =>
                      l.activeOnAsOf ? <Tag color="green">Đang áp dụng</Tag> : <Tag>Không áp dụng</Tag>,
                  },
                ]}
              />
            ),
          },
          {
            key: 'documents',
            label: 'Tài liệu',
            children: <ContractDocuments id={c.id} canWrite={canWrite} />,
          },
          { key: 'staffing', label: 'Định biên', children: <StaffingTab id={c.id} canWrite={canWrite} /> },
          {
            key: 'amendments',
            label: `Phụ lục (${c.amendments.length})`,
            children: (
              <Table<Amendment>
                rowKey="id"
                size="small"
                pagination={false}
                dataSource={c.amendments}
                columns={[
                  { title: 'Số phụ lục', dataIndex: 'number' },
                  { title: 'Loại', dataIndex: 'kindLabel' },
                  { title: 'Hiệu lực từ', render: (_, m) => fmtDate(m.effectiveFrom) },
                  { title: 'Ngày ký', render: (_, m) => fmtDate(m.signedOn) },
                  { title: 'Hết hạn mới', render: (_, m) => fmtDate(m.newEndDate) },
                  { title: 'Ghi chú', dataIndex: 'note' },
                ]}
              />
            ),
          },
        ]}
      />
      <AmendmentModal
        detail={c}
        open={amend}
        onClose={() => setAmend(false)}
        onSaved={() => {
          setAmend(false);
          d.reload();
        }}
      />
    </>
  );
}
