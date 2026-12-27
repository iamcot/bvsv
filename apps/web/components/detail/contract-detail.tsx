'use client';

import { PlusOutlined } from '@ant-design/icons';
import {
  App,
  Alert,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Form,
  Input,
  InputNumber,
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
  serviceType: { id?: string; name: string; hoursPerDay: number };
  quantity: number;
  unitPrice: number;
  fromDate: string;
  toDate: string | null;
  closedFrom: string | null;
  activeOnAsOf: boolean;
  note?: string | null;
  fullByContract?: boolean;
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
  serviceGroup?: { id: string; name: string } | null;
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
        fullByContract: !!l.fullByContract,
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
  positionName: string;
  required: number;
  planned: number;
  shifts: { name: string; headcount: number }[];
  rostered: number | null;
  diff: number | null;
  state: 'ok' | 'short' | 'no_post' | 'no_shift';
};
const STATE_TAG: Record<StaffRow['state'], { label: string; color: string }> = {
  ok: { label: 'Đã chia ca đủ', color: 'green' },
  short: { label: 'Chia ca chưa đủ so với hợp đồng', color: 'orange' },
  no_shift: { label: 'Chưa chia ca', color: 'red' },
  no_post: { label: 'Chưa có vị trí gác', color: 'red' },
};

function StaffingTab({ id }: { id: string }) {
  const [day, setDay] = useState<Dayjs>(dayjs());
  const st = useApi<{ rows: StaffRow[] }>(`/api/contracts/${id}/staffing?date=${day.format('YYYY-MM-DD')}`);
  return (
    <>
      <Space style={{ marginBottom: 12 }} wrap>
        <DatePicker allowClear={false} format="DD/MM/YYYY" value={day} onChange={(v) => v && setDay(v)} />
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
          { title: 'Hợp đồng cần', dataIndex: 'required', align: 'right' },
          {
            title: 'Đã chia ca (định biên)',
            render: (_, r) =>
              r.shifts.length ? r.shifts.map((x) => `${x.name}: ${x.headcount}`).join(' · ') : '—',
          },
          { title: 'Đã xếp lịch', align: 'right', render: (_, r) => r.rostered ?? '—' },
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

/** Nhãn trên, giá trị dưới: không bị bẻ chữ khi cột hẹp. `wide` chiếm cả hàng ở khung hẹp. */
function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`min-w-0 ${wide ? 'md:col-span-2 xl:col-span-3' : ''}`}>
      <div className="mb-0.5 text-xs text-muted">{label}</div>
      <div className="break-words text-sm">{children}</div>
    </div>
  );
}

type LineEdit = {
  siteId: string;
  serviceGroupId?: string;
  serviceTypeId: string;
  quantity: number;
  unitPrice?: number;
  period: [Dayjs, Dayjs | null];
  note?: string;
  fullByContract?: boolean;
};

type SiteRemoval = {
  siteCode: string;
  siteName: string;
  lines: number;
  requirements: number;
  draftAcceptances: number;
  blockers: string[];
  canRemove: boolean;
};

/** Admin gỡ một mục tiêu khỏi hợp đồng: xóa dòng hợp đồng, định biên sinh từ dòng đó và vị trí gác trống. */
function RemoveSiteModal({
  contractId,
  site,
  onClose,
  onDone,
}: {
  contractId: string;
  site: { id: string; code: string; name: string } | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { message } = App.useApp();
  const pv = useApi<SiteRemoval>(
    site ? `/api/contracts/${contractId}/sites/${site.id}/remove-preview` : null,
  );
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const p = pv.data;
  async function ok() {
    if (!site) return;
    setBusy(true);
    const err = await sendJson('DELETE', `/api/contracts/${contractId}/sites/${site.id}`);
    setBusy(false);
    if (err) return void message.error(err);
    message.success('Đã gỡ mục tiêu khỏi hợp đồng');
    setCode('');
    onDone();
  }
  return (
    <Modal
      open={Boolean(site)}
      title={`Gỡ mục tiêu khỏi hợp đồng: ${site?.name ?? ''}`}
      onCancel={() => {
        setCode('');
        onClose();
      }}
      onOk={() => void ok()}
      okText="Gỡ mục tiêu"
      okButtonProps={{
        danger: true,
        loading: busy,
        disabled: !p?.canRemove || code.trim().toUpperCase() !== site?.code.toUpperCase(),
      }}
      cancelText="Đóng"
      destroyOnHidden
    >
      {pv.error ? <Alert type="error" showIcon message={pv.error} /> : null}
      {!p && !pv.error ? <Typography.Text>Đang kiểm tra…</Typography.Text> : null}
      {p && p.blockers.length ? (
        <Alert
          type="error"
          showIcon
          message="Không gỡ được"
          description={
            <ul style={{ margin: 0, paddingLeft: 16 }}>
              {p.blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          }
        />
      ) : null}
      {p && p.canRemove ? (
        <Space direction="vertical" style={{ width: '100%' }}>
          <Typography.Text>
            Sẽ xóa TẤT CẢ <b>{p.lines}</b> dòng của mục tiêu này khỏi hợp đồng, <b>{p.requirements}</b> định
            biên sinh từ các dòng đó
            {p.draftAcceptances ? `, ${p.draftAcceptances} biên bản nghiệm thu nháp` : ''}; vị trí gác không
            còn dùng sẽ được dọn. Không hoàn tác được.
          </Typography.Text>
          <Typography.Text>Gõ lại mã mục tiêu ({p.siteCode}) để xác nhận:</Typography.Text>
          <Input value={code} onChange={(e) => setCode(e.target.value)} />
        </Space>
      ) : null}
    </Modal>
  );
}

/** Quản trị viên sửa dòng của hợp đồng đang hiệu lực. Không đổi được đơn giá (đổi bằng phụ lục). */
function LineEditModal({
  contractId,
  customerId,
  draft,
  line,
  onClose,
  onSaved,
}: {
  contractId: string;
  customerId: string;
  /** Hợp đồng nháp: sửa được cả đơn giá. */
  draft?: boolean;
  line: Line | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<LineEdit>();
  const [saving, setSaving] = useState(false);
  const types = useApi<{ id: string; name: string; hoursPerDay: number; isActive: boolean; kind?: string }[]>(
    line ? '/api/service-types' : null,
  );
  const sites = useApi<{ items: { id: string; code: string; name: string }[] }>(
    line ? `/api/sites?pageSize=100&isActive=true&customerId=${customerId}` : null,
  );
  async function ok() {
    if (!line) return;
    const v = await form.validateFields();
    setSaving(true);
    const err = await sendJson('PATCH', `/api/contracts/${contractId}/lines/${line.id}`, {
      ...(v.siteId !== line.site.id ? { siteId: v.siteId } : {}),
      ...(v.serviceTypeId !== line.serviceType.id
        ? { serviceTypeId: v.serviceTypeId, positionName: undefined }
        : {}),
      quantity: v.quantity,
      ...(draft && v.unitPrice !== undefined ? { unitPrice: v.unitPrice } : {}),
      fromDate: v.period[0].format('YYYY-MM-DD'),
      toDate: v.period[1] ? v.period[1].format('YYYY-MM-DD') : null,
      note: v.note?.trim() || null,
      fullByContract: !!v.fullByContract,
    });
    setSaving(false);
    if (err) return void message.error(err);
    message.success('Đã sửa dòng hợp đồng');
    onSaved();
  }
  return (
    <Modal
      title={line ? `Sửa dòng: ${line.positionName}` : ''}
      open={Boolean(line)}
      onCancel={onClose}
      onOk={() => void ok()}
      okText="Lưu"
      cancelText="Hủy"
      confirmLoading={saving}
      destroyOnHidden
    >
      {line ? (
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            siteId: line.site.id,
            serviceTypeId: line.serviceType.id,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            period: [dayjs(line.fromDate), line.toDate ? dayjs(line.toDate) : null],
            note: line.note ?? '',
            fullByContract: !!line.fullByContract,
          }}
        >
          {draft ? null : (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              message={`Đơn giá ${vnd(line.unitPrice)}/tháng không sửa ở đây. Muốn đổi giá hãy lập phụ lục "Đổi đơn giá".`}
            />
          )}
          <Form.Item name="siteId" label="Mục tiêu" rules={[{ required: true, message: 'Chọn mục tiêu' }]}>
            <Select
              showSearch
              optionFilterProp="label"
              popupMatchSelectWidth={false}
              styles={{ popup: { root: { minWidth: 320, maxWidth: 'min(560px, 92vw)' } } }}
              options={(sites.data?.items ?? []).map((s) => ({
                value: s.id,
                label: `${s.code} · ${s.name}`,
              }))}
            />
          </Form.Item>
          <Form.Item
            name="serviceTypeId"
            label="Vị trí (danh mục)"
            rules={[{ required: true, message: 'Chọn vị trí' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              popupMatchSelectWidth={false}
              styles={{ popup: { root: { minWidth: 320, maxWidth: 'min(560px, 92vw)' } } }}
              optionRender={(o) => <div className="whitespace-normal leading-snug">{o.label}</div>}
              options={(types.data ?? [])
                .filter((t) => t.kind !== 'group' && (t.isActive || t.id === line.serviceType.id))
                .map((t) => ({ value: t.id, label: `${t.name} (${t.hoursPerDay}h)` }))}
            />
          </Form.Item>
          <Form.Item name="quantity" label="Số lượng" rules={[{ required: true, message: 'Nhập số lượng' }]}>
            <InputNumber min={1} />
          </Form.Item>
          {draft ? (
            <Form.Item
              name="unitPrice"
              label="Đơn giá/tháng"
              rules={[{ required: true, message: 'Nhập đơn giá' }]}
            >
              <InputNumber<number>
                min={0}
                style={{ width: 180 }}
                formatter={(v) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                parser={(v) => Number((v ?? '').replace(/\./g, ''))}
              />
            </Form.Item>
          ) : null}
          <Form.Item name="period" label="Hiệu lực (từ – đến)">
            <DatePicker.RangePicker format="DD/MM/YYYY" allowEmpty={[false, true]} />
          </Form.Item>
          <Form.Item
            name="fullByContract"
            valuePropName="checked"
            extra="Nghiệm thu tính đủ giờ theo hợp đồng cho vị trí này, không cần xếp ca hay chấm công."
          >
            <Checkbox>Tính đủ theo hợp đồng, không cần ca</Checkbox>
          </Form.Item>
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea rows={2} maxLength={255} />
          </Form.Item>
        </Form>
      ) : null}
    </Modal>
  );
}

type HeaderValues = {
  number: string;
  orgUnitId: string;
  serviceGroupId?: string;
  period: [Dayjs, Dayjs];
  signedOn?: Dayjs | null;
  vatPercent: number;
  note?: string;
};

/** Sửa nội dung chung của hợp đồng (số, chi nhánh phụ trách, dịch vụ, thời hạn, VAT, ghi chú). Giá và dòng sửa ở bảng dòng. */
function HeaderEditModal({
  open,
  contract,
  onClose,
  onSaved,
}: {
  open: boolean;
  contract: Detail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<HeaderValues>();
  const [saving, setSaving] = useState(false);
  const units = useApi<{ id: string; name: string; kind: string; inScope: boolean; isActive: boolean }[]>(
    open ? '/api/org-units' : null,
  );
  const types = useApi<{ id: string; name: string; kind: string; isActive: boolean }[]>(
    open ? '/api/service-types' : null,
  );
  async function ok() {
    const v = await form.validateFields();
    setSaving(true);
    const err = await sendJson('PATCH', `/api/contracts/${contract.id}`, {
      number: v.number.trim(),
      orgUnitId: v.orgUnitId,
      serviceGroupId: v.serviceGroupId ?? null,
      startDate: v.period[0].format('YYYY-MM-DD'),
      endDate: v.period[1].format('YYYY-MM-DD'),
      signedOn: v.signedOn ? v.signedOn.format('YYYY-MM-DD') : null,
      vatPercent: v.vatPercent,
      note: v.note?.trim() || null,
    });
    setSaving(false);
    if (err) return void message.error(err);
    message.success('Đã sửa hợp đồng');
    onSaved();
  }
  return (
    <Modal
      title={`Sửa hợp đồng ${contract.number}`}
      open={open}
      onCancel={onClose}
      onOk={() => void ok()}
      okText="Lưu"
      cancelText="Hủy"
      confirmLoading={saving}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          number: contract.number,
          orgUnitId: contract.orgUnit.id,
          serviceGroupId: contract.serviceGroup?.id,
          period: [dayjs(contract.startDate), dayjs(contract.endDate)],
          signedOn: contract.signedOn ? dayjs(contract.signedOn) : null,
          vatPercent: Number(contract.vatPercent),
          note: contract.note ?? '',
        }}
      >
        <Form.Item
          name="number"
          label="Số hợp đồng"
          rules={[{ required: true, message: 'Nhập số hợp đồng' }]}
        >
          <Input />
        </Form.Item>
        <Form.Item name="serviceGroupId" label="Dịch vụ">
          <Select
            allowClear
            options={(types.data ?? [])
              .filter((t) => t.kind === 'group' && (t.isActive || t.id === contract.serviceGroup?.id))
              .map((t) => ({ value: t.id, label: t.name }))}
          />
        </Form.Item>
        <Form.Item
          name="orgUnitId"
          label="Chi nhánh phụ trách"
          rules={[{ required: true, message: 'Chọn chi nhánh' }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            options={(units.data ?? [])
              .filter((u) => (u.kind === 'branch' && u.inScope && u.isActive) || u.id === contract.orgUnit.id)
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
          <InputNumber min={0} max={100} />
        </Form.Item>
        <Form.Item name="note" label="Ghi chú">
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/** Thêm dòng dịch vụ vào hợp đồng nháp (hợp đồng đã hiệu lực đổi dòng bằng phụ lục). */
function AddLinesModal({
  contractId,
  customerId,
  open,
  onClose,
  onSaved,
}: {
  contractId: string;
  customerId: string;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<{ lines?: LineValues[] }>();
  const [saving, setSaving] = useState(false);
  async function ok() {
    const v = await form.validateFields();
    const lines = v.lines ?? [];
    if (!lines.length) return void message.warning('Thêm ít nhất một dòng dịch vụ');
    setSaving(true);
    for (const l of lines) {
      const { error } = await postJson(`/api/contracts/${contractId}/lines`, {
        ...l,
        postId: l.postId ?? null,
        shiftTemplateId: l.shiftTemplateId ?? null,
        fullByContract: !!l.fullByContract,
      });
      if (error) {
        setSaving(false);
        return void message.error(error);
      }
    }
    setSaving(false);
    message.success('Đã thêm dòng dịch vụ');
    form.resetFields();
    onSaved();
  }
  return (
    <Modal
      title="Thêm dòng dịch vụ"
      open={open}
      onCancel={onClose}
      onOk={() => void ok()}
      okText="Thêm"
      cancelText="Hủy"
      confirmLoading={saving}
      width={900}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" initialValues={{ lines: [{ quantity: 1 }] }}>
        <LineFields customerId={customerId} />
      </Form>
    </Modal>
  );
}

export function ContractDetail({ id, onGone }: { id: string; onGone?: () => void }) {
  const router = useRouter();
  const { can, me } = useAuth();
  const isAdmin = me.permissions.includes('*');
  const { message } = App.useApp();
  const [editLine, setEditLine] = useState<Line | null>(null);
  const [addLines, setAddLines] = useState(false);
  const [removeSite, setRemoveSite] = useState<Line['site'] | null>(null);
  const [asOf, setAsOf] = useState<Dayjs>(dayjs());
  const [amend, setAmend] = useState(false);
  const [editHead, setEditHead] = useState(false);
  const d = useApi<Detail>(`/api/contracts/${id}?asOf=${asOf.format('YYYY-MM-DD')}`);
  const c = d.data;
  const canWrite = can('contracts.write');

  const groups = useApi<{ id: string; name: string; kind: string; isActive: boolean }[]>(
    isAdmin ? '/api/service-types' : null,
  );
  async function setGroup(serviceGroupId: string) {
    const err = await sendJson('PATCH', `/api/contracts/${id}`, { serviceGroupId });
    if (err) return void message.error(err);
    message.success('Đã đổi dịch vụ');
    d.reload();
  }
  async function removeLine(lineId: string) {
    const err = await sendJson('DELETE', `/api/contracts/${id}/lines/${lineId}`);
    if (err) return void message.error(err);
    message.success('Đã xóa dòng');
    d.reload();
  }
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
          {c.serviceGroup ? <Tag color="gold">{c.serviceGroup.name}</Tag> : <Tag>Chưa chọn dịch vụ</Tag>}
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
            {c.displayStatus === 'expired' ||
            c.status === 'active' ||
            c.status === 'terminated' ||
            c.status === 'cancelled' ? (
              <Popconfirm
                title={
                  c.status === 'terminated' || c.status === 'cancelled'
                    ? 'Xóa hợp đồng đã thanh lý/hủy?'
                    : c.status === 'active' && c.displayStatus !== 'expired'
                      ? 'Xóa hợp đồng đang còn hiệu lực?'
                      : 'Xóa hợp đồng đã hết hạn?'
                }
                description="Xóa luôn toàn bộ dòng dịch vụ, phụ lục, công nợ (phải thu), định biên sinh từ hợp đồng và các vị trí gác không còn dùng. Không hoàn tác được."
                okText="Xóa tất cả"
                onConfirm={() => void remove()}
              >
                <Button danger>Xóa hợp đồng</Button>
              </Popconfirm>
            ) : null}
            {c.status !== 'terminated' && c.status !== 'cancelled' ? (
              <Button onClick={() => setEditHead(true)}>Sửa hợp đồng</Button>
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
        <div className="grid gap-x-8 gap-y-4 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Khách hàng" wide>
            {c.customer.name}
          </Field>
          <Field label="Chi nhánh khách hàng">{c.customerBranch?.name ?? 'Cả khách hàng'}</Field>
          <Field label="Chi nhánh phụ trách">{c.orgUnit.name}</Field>
          <Field label="Thời hạn">
            {fmtDate(c.startDate)} – {fmtDate(c.endDate)}
            {c.displayStatus === 'expiring' ? ` (còn ${c.daysLeft} ngày)` : ''}
          </Field>
          <Field label="Ngày ký">{fmtDate(c.signedOn)}</Field>
          <Field label="Người phụ trách">{c.owner?.fullName ?? '—'}</Field>
          <Field label="Dịch vụ">
            {isAdmin && c.status !== 'terminated' && c.status !== 'cancelled' ? (
              <Select
                size="small"
                style={{ minWidth: 200 }}
                value={c.serviceGroup?.id}
                placeholder="Chọn dịch vụ"
                onChange={(v) => void setGroup(v)}
                options={(groups.data ?? [])
                  .filter((t) => t.kind === 'group' && (t.isActive || t.id === c.serviceGroup?.id))
                  .map((t) => ({ value: t.id, label: t.name }))}
              />
            ) : (
              (c.serviceGroup?.name ?? '—')
            )}
          </Field>
          <Field label="VAT">{Number(c.vatPercent)}%</Field>
          <Field label="Ghi chú" wide>
            {c.note ?? '—'}
          </Field>
        </div>
      </Card>
      {/* Dính trên đầu khi cuộn để đối chiếu giá trị với các dòng bên dưới. */}
      <div className="contract-value-sticky">
        <Card
          size="small"
          title="Giá trị tại ngày"
          extra={
            <DatePicker
              allowClear={false}
              format="DD/MM/YYYY"
              value={asOf}
              onChange={(v) => v && setAsOf(v)}
            />
          }
        >
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Field label="Số vị trí">{c.value.quantity}</Field>
            <Field label="Chưa VAT / tháng">{vnd(c.value.monthlyExVat)}</Field>
            <Field label="VAT">{vnd(c.value.monthlyVat)}</Field>
            <Field label="Gồm VAT / tháng">
              <b>{vnd(c.value.monthlyTotal)}</b>
            </Field>
          </div>
        </Card>
      </div>
      <HeaderEditModal
        open={editHead}
        contract={c}
        onClose={() => setEditHead(false)}
        onSaved={() => {
          setEditHead(false);
          d.reload();
        }}
      />
      <RemoveSiteModal
        contractId={c.id}
        site={removeSite}
        onClose={() => setRemoveSite(null)}
        onDone={() => {
          setRemoveSite(null);
          d.reload();
        }}
      />
      <AddLinesModal
        contractId={c.id}
        customerId={c.customer.id}
        open={addLines}
        onClose={() => setAddLines(false)}
        onSaved={() => {
          setAddLines(false);
          d.reload();
        }}
      />
      <LineEditModal
        contractId={c.id}
        customerId={c.customer.id}
        draft={c.status === 'draft'}
        line={editLine}
        onClose={() => setEditLine(null)}
        onSaved={() => {
          setEditLine(null);
          d.reload();
        }}
      />
      <Tabs
        items={[
          {
            key: 'lines',
            label: `Dịch vụ (${c.lines.length})`,
            children: (
              <>
                {canWrite && c.status === 'draft' ? (
                  <Button
                    style={{ marginBottom: 8 }}
                    icon={<PlusOutlined />}
                    onClick={() => setAddLines(true)}
                  >
                    Thêm dòng dịch vụ
                  </Button>
                ) : null}
                <Table<Line>
                  rowKey="id"
                  size="small"
                  pagination={false}
                  dataSource={c.lines}
                  scroll={{ x: 'max-content' }}
                  rowClassName={(l) => (l.activeOnAsOf ? '' : 'ant-table-row-disabled')}
                  columns={[
                    {
                      title: 'Mục tiêu',
                      width: 240,
                      render: (_, l) => (
                        <div>
                          <div>{l.site.name}</div>
                          <div className="text-xs text-muted">{l.site.code}</div>
                        </div>
                      ),
                    },
                    {
                      title: 'Vị trí',
                      width: 240,
                      render: (_, l) => (
                        <div>
                          {l.positionName}
                          {l.fullByContract ? (
                            <Tag color="blue" style={{ marginLeft: 6 }}>
                              Tính đủ, không cần ca
                            </Tag>
                          ) : null}
                        </div>
                      ),
                    },
                    { title: 'Giờ/ngày', width: 90, render: (_, l) => `${l.serviceType.hoursPerDay}h` },
                    { title: 'SL', dataIndex: 'quantity', align: 'right', width: 56 },
                    {
                      title: 'Đơn giá/tháng',
                      align: 'right',
                      width: 130,
                      render: (_, l) => <span className="whitespace-nowrap">{vnd(l.unitPrice)}</span>,
                    },
                    {
                      title: 'Thành tiền/tháng',
                      align: 'right',
                      width: 140,
                      render: (_, l) => (
                        <span className="whitespace-nowrap">{vnd(l.quantity * l.unitPrice)}</span>
                      ),
                    },
                    {
                      title: 'Hiệu lực',
                      width: 190,
                      render: (_, l) => (
                        <span className="whitespace-nowrap">
                          {fmtDate(l.fromDate)} – {fmtDate(l.closedFrom ?? l.toDate)}
                        </span>
                      ),
                    },
                    ...((isAdmin || (canWrite && c.status === 'draft')) &&
                    c.status !== 'terminated' &&
                    c.status !== 'cancelled'
                      ? [
                          {
                            title: '',
                            key: 'remove',
                            render: (_: unknown, l: Line) => (
                              <Space orientation="vertical" size={4}>
                                <Popconfirm
                                  title="Xóa riêng dòng này?"
                                  description={`Chỉ xóa dòng "${l.positionName}" và định biên sinh từ dòng này; các dòng khác giữ nguyên.`}
                                  okText="Xóa dòng"
                                  onConfirm={() => void removeLine(l.id)}
                                >
                                  <Button size="small" danger block>
                                    Xóa dòng
                                  </Button>
                                </Popconfirm>
                                {isAdmin ? (
                                  <Button size="small" danger block onClick={() => setRemoveSite(l.site)}>
                                    Gỡ cả mục tiêu
                                  </Button>
                                ) : null}
                              </Space>
                            ),
                          },
                        ]
                      : []),
                    {
                      title: '',
                      fixed: 'right',
                      render: (_, l) => (
                        <Space>
                          {l.activeOnAsOf ? <Tag color="green">Đang áp dụng</Tag> : <Tag>Không áp dụng</Tag>}
                          {(isAdmin && c.status === 'active') || (canWrite && c.status === 'draft') ? (
                            <Button size="small" onClick={() => setEditLine(l)}>
                              Sửa
                            </Button>
                          ) : null}
                        </Space>
                      ),
                    },
                  ]}
                />
              </>
            ),
          },
          {
            key: 'documents',
            label: 'Hồ sơ',
            children: <ContractDocuments id={c.id} canWrite={canWrite} />,
          },
          { key: 'staffing', label: 'Định biên', children: <StaffingTab id={c.id} /> },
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
