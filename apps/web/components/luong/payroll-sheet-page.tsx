'use client';

import { DownloadOutlined, EditOutlined, PlusOutlined, UploadOutlined } from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Segmented,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useRef, useState } from 'react';
import { DEDUCTION_ITEMS, type DeductionItems } from '@bvsv/shared';
import { useAuth } from '../auth-provider';
import { apiUpload } from '../../lib/auth';
import { checkExcel } from '../../lib/upload';
import { UploadProgress } from '../upload-progress';
import { downloadFile, postJson, readError, sendJson, useApi } from '../../lib/use-api';
import { useWorkUnit } from '../work-unit';
import { MonthBar, PayrollGuard, thisMonth, vnd } from './common';

type Row = {
  id: string;
  runStatus: 'draft' | 'approved';
  orgUnitName: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  siteName: string | null;
  workedHours: number;
  basePay: number;
  overtimePay: number;
  nightPay: number;
  holidayPay: number;
  allowance: number;
  extraPay: number;
  gross: number;
  employeeInsurance: number;
  deductionItems: DeductionItems;
  deduction: number;
  net: number;
  payAmount: number;
  payUnitId: string | null;
  payChannelId: string | null;
  bankName: string | null;
  accountLast4: string | null;
  hasAccount: boolean;
  warnings: string[];
};
type Sheet = {
  rows: Row[];
  runs: { id: string; orgUnitName: string; status: 'draft' | 'approved' }[];
  totals: {
    employees: number;
    gross: number;
    deduction: number;
    net: number;
    payAmount: number;
    noUnit: number;
    noChannel: number;
    noAccount: number;
  };
};
type Unit = {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
  note: string | null;
};
type Channel = Unit & { transferFee: number };
type Plan = {
  groups: {
    payUnitId: string | null;
    payChannelId: string | null;
    payUnitName: string;
    payChannelCode: string;
    transfers: number;
    amount: number;
    fee: number;
  }[];
  totals: { transfers: number; amount: number; fee: number; unassigned: number };
};
type Profile = {
  bankName: string | null;
  bankBranch: string | null;
  accountLast4: string | null;
  hasAccount: boolean;
  insuredWage: number | null;
  payUnitId: string | null;
  payChannelId: string | null;
};
type ImportResult = {
  applied: boolean;
  rows: number;
  matched: number;
  notFound: number;
  updated: number;
  unknownChannels: string[];
  unknownUnits: string[];
};
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function PayrollSheetPage() {
  return (
    <PayrollGuard>
      <Inner />
    </PayrollGuard>
  );
}

function Inner() {
  const { can } = useAuth();
  const canWrite = can('payroll.write');
  const { scoped } = useWorkUnit();
  const [month, setMonth] = useState(thisMonth());
  const sheet = useApi<Sheet>(scoped(`/api/payroll-sheet?month=${month}`));
  const plan = useApi<Plan>(scoped(`/api/payroll-sheet/payout?month=${month}`));
  const units = useApi<Unit[]>('/api/pay-units');
  const channels = useApi<Channel[]>('/api/pay-channels');
  const reloadAll = () => {
    sheet.reload();
    plan.reload();
  };
  return (
    <>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Bảng lương kế toán
      </Typography.Title>
      <MonthBar month={month} setMonth={setMonth}>
        {canWrite ? (
          <Button
            icon={<DownloadOutlined />}
            onClick={async () => {
              const e = await downloadFile(
                scoped(`/api/payroll-sheet/export?month=${month}`),
                `bang-luong-ke-toan-${month}.xlsx`,
              );
              if (e) Modal.error({ title: 'Không xuất được', content: e });
            }}
          >
            Xuất Excel theo mẫu kế toán
          </Button>
        ) : null}
      </MonthBar>
      <Tabs
        items={[
          {
            key: 'sheet',
            label: 'Bảng lương',
            children: (
              <SheetTab
                data={sheet.data}
                loading={sheet.loading}
                error={sheet.error}
                units={units.data ?? []}
                channels={channels.data ?? []}
                canWrite={canWrite}
                reload={reloadAll}
              />
            ),
          },
          {
            key: 'plan',
            label: 'Kế hoạch chi',
            children: <PlanTab data={plan.data} loading={plan.loading} error={plan.error} />,
          },
          {
            key: 'cat',
            label: 'Đơn vị chi & kênh chi',
            children: (
              <CatalogTab
                units={units.data ?? []}
                channels={channels.data ?? []}
                canWrite={canWrite}
                reload={() => {
                  units.reload();
                  channels.reload();
                  reloadAll();
                }}
              />
            ),
          },
        ]}
      />
    </>
  );
}

function SheetTab({
  data,
  loading,
  error,
  units,
  channels,
  canWrite,
  reload,
}: {
  data: Sheet | null;
  loading: boolean;
  error: string;
  units: Unit[];
  channels: Channel[];
  canWrite: boolean;
  reload: () => void;
}) {
  const { message } = App.useApp();
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<Row | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [importing, setImporting] = useState(false);
  const rows = (data?.rows ?? []).filter((r) => {
    if (filter === 'noUnit') return r.payAmount > 0 && (!r.payUnitId || !r.payChannelId);
    if (filter === 'noAccount') return r.payAmount > 0 && !r.hasAccount;
    if (filter === 'warn') return r.warnings.length > 0;
    return true;
  });
  const unitOpts = units.filter((u) => u.isActive).map((u) => ({ value: u.id, label: u.code }));
  const chOpts = channels.filter((c) => c.isActive).map((c) => ({ value: c.id, label: c.code }));

  async function assignOne(r: Row, patch: { payUnitId?: string | null; payChannelId?: string | null }) {
    const e = await postJson('/api/payroll-sheet/assign', { lineIds: [r.id], ...patch });
    if (e.error) return void message.error(e.error);
    reload();
  }
  const t = data?.totals;
  return (
    <>
      {error ? <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} /> : null}
      {!loading && data && data.runs.length === 0 ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message="Tháng này chưa có bảng lương. Vào “Công tính lương” hoặc “Lương và phụ cấp” để tính bảng lương nháp của chi nhánh, rồi quay lại đây nhập khoản trừ và chia đơn vị chi."
        />
      ) : null}
      <Card style={{ marginBottom: 16 }}>
        <Space size={40} wrap>
          <Statistic title="Nhân viên" value={t?.employees ?? 0} />
          <Statistic title="Tổng thu nhập" value={vnd(t?.gross ?? 0)} />
          <Statistic title="Tổng khoản trừ" value={vnd(t?.deduction ?? 0)} />
          <Statistic title="Còn lại" value={vnd(t?.net ?? 0)} />
          <Statistic title="Tiền chuyển (làm tròn nghìn)" value={vnd(t?.payAmount ?? 0)} />
        </Space>
      </Card>
      <Space wrap style={{ marginBottom: 12 }}>
        <Segmented
          value={filter}
          onChange={(v) => setFilter(String(v))}
          options={[
            { value: 'all', label: 'Tất cả' },
            {
              value: 'noUnit',
              label: `Chưa gán đơn vị/kênh (${Math.max(t?.noUnit ?? 0, t?.noChannel ?? 0)})`,
            },
            { value: 'noAccount', label: `Thiếu tài khoản (${t?.noAccount ?? 0})` },
            { value: 'warn', label: 'Có cảnh báo' },
          ]}
        />
        {canWrite ? (
          <>
            <Button disabled={selected.length === 0} onClick={() => setAssigning(true)}>
              Gán đơn vị chi / kênh cho {selected.length} dòng
            </Button>
            <Button icon={<UploadOutlined />} onClick={() => setImporting(true)}>
              Nhập hồ sơ chi trả từ Excel
            </Button>
          </>
        ) : null}
      </Space>
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<Row>
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={rows}
          pagination={{ pageSize: 50, showSizeChanger: false }}
          scroll={{ x: 'max-content' }}
          rowSelection={
            canWrite ? { selectedRowKeys: selected, onChange: (k) => setSelected(k as string[]) } : undefined
          }
          columns={[
            { title: 'Chi nhánh', dataIndex: 'orgUnitName' },
            { title: 'Mã NV', dataIndex: 'employeeCode' },
            { title: 'Họ và tên', dataIndex: 'employeeName' },
            { title: 'Mục tiêu', dataIndex: 'siteName', render: (v: string | null) => v ?? '—' },
            { title: 'Giờ làm', dataIndex: 'workedHours', align: 'right' },
            {
              title: 'Lương',
              align: 'right',
              render: (_, r) => vnd(r.basePay + r.overtimePay + r.nightPay + r.holidayPay),
            },
            { title: 'Phụ cấp', dataIndex: 'allowance', align: 'right', render: vnd },
            { title: 'Khác', dataIndex: 'extraPay', align: 'right', render: vnd },
            { title: 'Tổng thu nhập', dataIndex: 'gross', align: 'right', render: vnd },
            { title: 'BHXH', dataIndex: 'employeeInsurance', align: 'right', render: vnd },
            { title: 'Khoản trừ', dataIndex: 'deduction', align: 'right', render: vnd },
            { title: 'Còn lại', dataIndex: 'net', align: 'right', render: (v: number) => <b>{vnd(v)}</b> },
            {
              title: 'Tiền chuyển',
              dataIndex: 'payAmount',
              align: 'right',
              render: (v: number) => <b>{vnd(v)}</b>,
            },
            {
              title: 'Đơn vị chi',
              render: (_, r) => (
                <Select
                  size="small"
                  allowClear
                  disabled={!canWrite}
                  style={{ width: 96 }}
                  placeholder="—"
                  options={unitOpts}
                  value={r.payUnitId ?? undefined}
                  onChange={(v) => void assignOne(r, { payUnitId: v ?? null })}
                />
              ),
            },
            {
              title: 'Kênh',
              render: (_, r) => (
                <Select
                  size="small"
                  allowClear
                  disabled={!canWrite}
                  style={{ width: 84 }}
                  placeholder="—"
                  options={chOpts}
                  value={r.payChannelId ?? undefined}
                  onChange={(v) => void assignOne(r, { payChannelId: v ?? null })}
                />
              ),
            },
            {
              title: 'Tài khoản',
              render: (_, r) =>
                r.hasAccount ? (
                  <span>
                    {r.bankName ?? 'NH'} …{r.accountLast4}
                  </span>
                ) : (
                  <Tag color="warning">Chưa có</Tag>
                ),
            },
            {
              title: '',
              fixed: 'right',
              render: (_, r) => (
                <Button size="small" type="link" icon={<EditOutlined />} onClick={() => setEditing(r)}>
                  Sửa
                </Button>
              ),
            },
          ]}
        />
      </Card>
      <EditDrawer
        row={editing}
        canWrite={canWrite}
        onClose={() => setEditing(null)}
        onSaved={reload}
        units={units}
        channels={channels}
      />
      <AssignModal
        open={assigning}
        ids={selected}
        units={units}
        channels={channels}
        onClose={() => setAssigning(false)}
        onDone={() => {
          setAssigning(false);
          setSelected([]);
          reload();
        }}
      />
      <ImportModal open={importing} onClose={() => setImporting(false)} onDone={reload} />
    </>
  );
}

function EditDrawer({
  row,
  canWrite,
  onClose,
  onSaved,
  units,
  channels,
}: {
  row: Row | null;
  canWrite: boolean;
  onClose: () => void;
  onSaved: () => void;
  units: Unit[];
  channels: Channel[];
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [pform] = Form.useForm();
  const profile = useApi<Profile>(row ? `/api/employee-pay-profile/${row.employeeId}` : null);
  const draft = row?.runStatus === 'draft';
  const total = (v: Record<string, number | null | undefined> | undefined) =>
    Object.values(v ?? {}).reduce<number>((n, x) => n + (x ?? 0), 0);

  async function saveLine() {
    if (!row) return;
    const v = await form.validateFields();
    const items: Record<string, number> = {};
    for (const d of DEDUCTION_ITEMS) items[d.key] = Number(v[d.key] ?? 0);
    const err = await sendJson('PATCH', `/api/payroll-sheet/lines/${row.id}`, {
      extraPay: Number(v.extraPay ?? 0),
      deductionItems: items,
      deductionNote: v.deductionNote || null,
    });
    if (err) return void message.error(err);
    message.success('Đã lưu');
    onSaved();
    onClose();
  }
  async function saveProfile() {
    if (!row) return;
    const v = await pform.validateFields();
    const err = await sendJson('PUT', `/api/employee-pay-profile/${row.employeeId}`, {
      bankName: v.bankName || null,
      bankBranch: v.bankBranch || null,
      ...(v.account ? { account: v.account } : {}),
      payUnitId: v.payUnitId ?? null,
      payChannelId: v.payChannelId ?? null,
    });
    if (err) return void message.error(err);
    message.success('Đã lưu hồ sơ chi trả');
    profile.reload();
    onSaved();
  }

  return (
    <Drawer
      open={!!row}
      onClose={onClose}
      width={460}
      destroyOnHidden
      title={row ? `${row.employeeName} · ${row.employeeCode}` : ''}
    >
      {row ? (
        <>
          <Typography.Title level={5}>Thu nhập khác và khoản trừ</Typography.Title>
          {!draft ? (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              message="Bảng lương đã duyệt. Mở lại bảng lương trước khi sửa số tiền."
            />
          ) : null}
          <Form
            form={form}
            layout="vertical"
            disabled={!draft || !canWrite}
            initialValues={{
              extraPay: row.extraPay,
              deductionNote: undefined,
              ...Object.fromEntries(DEDUCTION_ITEMS.map((d) => [d.key, row.deductionItems[d.key] ?? 0])),
            }}
          >
            <Form.Item name="extraPay" label="Khác (thu nhập cộng thêm)">
              <InputNumber style={{ width: '100%' }} min={0} step={10000} />
            </Form.Item>
            {DEDUCTION_ITEMS.map((d) => (
              <Form.Item key={d.key} name={d.key} label={d.label} style={{ marginBottom: 8 }}>
                <InputNumber style={{ width: '100%' }} min={0} step={10000} />
              </Form.Item>
            ))}
            <Form.Item name="deductionNote" label="Ghi chú khoản trừ" style={{ marginTop: 8 }}>
              <Input maxLength={300} />
            </Form.Item>
            <Form.Item noStyle shouldUpdate>
              {() => {
                const items = Object.fromEntries(
                  DEDUCTION_ITEMS.map((d) => [d.key, form.getFieldValue(d.key)]),
                );
                const extra = Number(form.getFieldValue('extraPay') ?? 0);
                const net = row.gross - row.extraPay + extra - row.employeeInsurance - total(items);
                return (
                  <Alert
                    type="success"
                    style={{ marginBottom: 12 }}
                    message={`Còn lại ${vnd(net)} · chuyển ${vnd(net > 0 ? Math.round(net / 1000) * 1000 : 0)}`}
                    description={`BHXH người lao động ${vnd(row.employeeInsurance)} do hệ thống tính từ mức lương.`}
                  />
                );
              }}
            </Form.Item>
            {draft && canWrite ? (
              <Button type="primary" onClick={() => void saveLine()}>
                Lưu
              </Button>
            ) : null}
          </Form>
          <Typography.Title level={5} style={{ marginTop: 24 }}>
            Hồ sơ chi trả
          </Typography.Title>
          {profile.data ? (
            <Form
              form={pform}
              layout="vertical"
              disabled={!canWrite}
              initialValues={{
                bankName: profile.data.bankName ?? undefined,
                bankBranch: profile.data.bankBranch ?? undefined,
                payUnitId: profile.data.payUnitId ?? undefined,
                payChannelId: profile.data.payChannelId ?? undefined,
              }}
            >
              <Form.Item name="bankName" label="Ngân hàng">
                <Input maxLength={100} />
              </Form.Item>
              <Form.Item
                name="account"
                label="Số tài khoản"
                extra={
                  profile.data.hasAccount
                    ? `Đang lưu: …${profile.data.accountLast4}. Để trống để giữ nguyên.`
                    : 'Chưa có'
                }
              >
                <Input maxLength={30} inputMode="numeric" />
              </Form.Item>
              <Form.Item name="payUnitId" label="Đơn vị chi mặc định">
                <Select
                  allowClear
                  options={units
                    .filter((u) => u.isActive)
                    .map((u) => ({ value: u.id, label: `${u.code} · ${u.name}` }))}
                />
              </Form.Item>
              <Form.Item name="payChannelId" label="Kênh chi mặc định">
                <Select
                  allowClear
                  options={channels
                    .filter((c) => c.isActive)
                    .map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` }))}
                />
              </Form.Item>
              {canWrite ? <Button onClick={() => void saveProfile()}>Lưu hồ sơ chi trả</Button> : null}
            </Form>
          ) : null}
        </>
      ) : null}
    </Drawer>
  );
}

function AssignModal({
  open,
  ids,
  units,
  channels,
  onClose,
  onDone,
}: {
  open: boolean;
  ids: string[];
  units: Unit[];
  channels: Channel[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { message } = App.useApp();
  const [unit, setUnit] = useState<string | undefined>();
  const [channel, setChannel] = useState<string | undefined>();
  const [def, setDef] = useState(true);
  async function ok() {
    if (!unit && !channel) return void message.warning('Chọn đơn vị chi hoặc kênh chi');
    const r = await postJson('/api/payroll-sheet/assign', {
      lineIds: ids,
      ...(unit ? { payUnitId: unit } : {}),
      ...(channel ? { payChannelId: channel } : {}),
      saveAsDefault: def,
    });
    if (r.error) return void message.error(r.error);
    message.success(`Đã gán cho ${ids.length} dòng`);
    setUnit(undefined);
    setChannel(undefined);
    onDone();
  }
  return (
    <Modal
      open={open}
      onCancel={onClose}
      onOk={() => void ok()}
      okText="Gán"
      cancelText="Hủy"
      title={`Gán cho ${ids.length} dòng`}
    >
      <Space direction="vertical" style={{ width: '100%' }}>
        <Select
          allowClear
          placeholder="Đơn vị chi (giữ nguyên nếu để trống)"
          style={{ width: '100%' }}
          value={unit}
          onChange={setUnit}
          options={units
            .filter((u) => u.isActive)
            .map((u) => ({ value: u.id, label: `${u.code} · ${u.name}` }))}
        />
        <Select
          allowClear
          placeholder="Kênh chi (giữ nguyên nếu để trống)"
          style={{ width: '100%' }}
          value={channel}
          onChange={setChannel}
          options={channels
            .filter((c) => c.isActive)
            .map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` }))}
        />
        <Checkbox checked={def} onChange={(e) => setDef(e.target.checked)}>
          Dùng làm mặc định cho các tháng sau
        </Checkbox>
      </Space>
    </Modal>
  );
}

function ImportModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { message } = App.useApp();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);

  async function run(apply: boolean) {
    if (!file) return;
    setBusy(true);
    setProgress(0);
    try {
      const res = await apiUpload(`/api/payroll-sheet/import-profiles?apply=${apply ? 1 : 0}`, file, {
        headers: { 'content-type': XLSX_MIME },
        onProgress: setProgress,
      });
      if (!res.ok) return void message.error(await readError(res));
      const r = (await res.json()) as ImportResult;
      setResult(r);
      if (apply) {
        message.success(`Đã cập nhật ${r.updated} hồ sơ`);
        onDone();
      }
    } catch (e) {
      message.error(e instanceof Error ? e.message : 'Không kết nối được máy chủ.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }
  const close = () => {
    setFile(null);
    setResult(null);
    onClose();
  };
  return (
    <Modal
      open={open}
      onCancel={close}
      footer={null}
      title="Nhập hồ sơ chi trả từ bảng lương Excel"
      width={560}
    >
      <Typography.Paragraph type="secondary">
        Chọn bảng lương của kế toán (.xlsx). Hệ thống khớp theo CCCD, lấy số tài khoản, ngân hàng và kênh chi
        (CK1–CK5, TM) của từng người. Bước đầu chỉ xem trước, chưa ghi gì. File không được lưu lại.
      </Typography.Paragraph>
      <input
        ref={input}
        type="file"
        accept=".xlsx"
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          const bad = f ? checkExcel(f, 10) : null;
          if (bad) {
            message.error(bad);
            e.target.value = '';
          }
          setFile(bad ? null : f);
          setResult(null);
        }}
      />
      <div style={{ marginTop: 8 }}>
        <UploadProgress fraction={progress} />
      </div>
      <div style={{ marginTop: 12 }}>
        <Space>
          <Button disabled={!file} loading={busy} onClick={() => void run(false)}>
            Xem trước
          </Button>
          <Button
            type="primary"
            disabled={!result || result.matched === 0 || result.applied}
            loading={busy}
            onClick={() => void run(true)}
          >
            Ghi {result?.matched ?? 0} hồ sơ
          </Button>
        </Space>
      </div>
      {result ? (
        <Alert
          style={{ marginTop: 12 }}
          type={result.applied ? 'success' : 'info'}
          showIcon
          message={`${result.rows} dòng trong file · khớp ${result.matched} nhân viên · không thấy ${result.notFound}`}
          description={
            result.unknownChannels.length || result.unknownUnits.length
              ? `Chưa có trong danh mục: ${[...result.unknownChannels, ...result.unknownUnits].join(', ')}. Thêm ở tab “Đơn vị chi & kênh chi” rồi nhập lại.`
              : undefined
          }
        />
      ) : null}
    </Modal>
  );
}

function PlanTab({ data, loading, error }: { data: Plan | null; loading: boolean; error: string }) {
  return (
    <>
      {error ? <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} /> : null}
      {data && data.totals.unassigned > 0 ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message={`Còn ${data.totals.unassigned} người chưa gán đơn vị chi. Gán ở tab “Bảng lương” để kế hoạch chi đầy đủ.`}
        />
      ) : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table
          rowKey={(g) => `${g.payUnitId}|${g.payChannelId}`}
          loading={loading}
          dataSource={data?.groups ?? []}
          pagination={false}
          columns={[
            { title: 'Đơn vị chi', dataIndex: 'payUnitName' },
            { title: 'Kênh', dataIndex: 'payChannelCode' },
            { title: 'Số lượt chuyển', dataIndex: 'transfers', align: 'right' },
            { title: 'Số tiền', dataIndex: 'amount', align: 'right', render: vnd },
            { title: 'Phí chuyển (ước tính)', dataIndex: 'fee', align: 'right', render: vnd },
          ]}
          summary={() =>
            data ? (
              <Table.Summary.Row>
                <Table.Summary.Cell index={0} colSpan={2}>
                  <b>Tổng</b>
                </Table.Summary.Cell>
                <Table.Summary.Cell index={2} align="right">
                  <b>{data.totals.transfers}</b>
                </Table.Summary.Cell>
                <Table.Summary.Cell index={3} align="right">
                  <b>{vnd(data.totals.amount)}</b>
                </Table.Summary.Cell>
                <Table.Summary.Cell index={4} align="right">
                  <b>{vnd(data.totals.fee)}</b>
                </Table.Summary.Cell>
              </Table.Summary.Row>
            ) : null
          }
        />
      </Card>
      <Typography.Paragraph type="secondary" style={{ marginTop: 12 }}>
        Đơn vị chi là công ty trong nhóm đứng ra chi tiền; kênh chi (CK1–CK5, TM) là cách kế toán tách nhỏ
        khoản chuyển khoản. Hệ thống chỉ ghi nhận để kế toán chia, không tự quyết. Phí chuyển = số lượt × phí
        của kênh.
      </Typography.Paragraph>
    </>
  );
}

function CatalogTab({
  units,
  channels,
  canWrite,
  reload,
}: {
  units: Unit[];
  channels: Channel[];
  canWrite: boolean;
  reload: () => void;
}) {
  const { message } = App.useApp();
  const [adding, setAdding] = useState<'unit' | 'channel' | null>(null);
  const [form] = Form.useForm();

  async function add() {
    const v = await form.validateFields();
    const { error } = await postJson(adding === 'unit' ? '/api/pay-units' : '/api/pay-channels', {
      code: v.code,
      name: v.name,
      ...(adding === 'channel' ? { transferFee: Number(v.transferFee ?? 0) } : {}),
    });
    if (error) return void message.error(error);
    form.resetFields();
    setAdding(null);
    reload();
  }
  async function toggle(kind: 'pay-units' | 'pay-channels', id: string, isActive: boolean) {
    const err = await sendJson('PATCH', `/api/${kind}/${id}`, { isActive });
    if (err) return void message.error(err);
    reload();
  }
  async function fee(id: string, transferFee: number | null) {
    if (transferFee == null) return;
    const err = await sendJson('PATCH', `/api/pay-channels/${id}`, { transferFee });
    if (err) return void message.error(err);
    reload();
  }
  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card
        title="Đơn vị chi (công ty trong nhóm)"
        extra={
          canWrite ? (
            <Button icon={<PlusOutlined />} onClick={() => setAdding('unit')}>
              Thêm
            </Button>
          ) : null
        }
        styles={{ body: { padding: 0 } }}
      >
        <Table<Unit>
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={units}
          columns={[
            { title: 'Mã', dataIndex: 'code' },
            { title: 'Tên', dataIndex: 'name' },
            {
              title: 'Đang dùng',
              render: (_, r) => (
                <Switch
                  checked={r.isActive}
                  disabled={!canWrite}
                  onChange={(v) => void toggle('pay-units', r.id, v)}
                />
              ),
            },
          ]}
        />
      </Card>
      <Card
        title="Kênh chi (CK1–CK5, TM)"
        extra={
          canWrite ? (
            <Button icon={<PlusOutlined />} onClick={() => setAdding('channel')}>
              Thêm
            </Button>
          ) : null
        }
        styles={{ body: { padding: 0 } }}
      >
        <Table<Channel>
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={channels}
          columns={[
            { title: 'Mã', dataIndex: 'code' },
            { title: 'Tên', dataIndex: 'name' },
            {
              title: 'Phí chuyển mỗi lượt',
              render: (_, r) => (
                <InputNumber
                  size="small"
                  min={0}
                  step={100}
                  disabled={!canWrite}
                  defaultValue={r.transferFee}
                  onBlur={(e) => {
                    const n = Number(e.target.value.replace(/\D/g, ''));
                    if (n !== r.transferFee) void fee(r.id, n);
                  }}
                />
              ),
            },
            {
              title: 'Đang dùng',
              render: (_, r) => (
                <Switch
                  checked={r.isActive}
                  disabled={!canWrite}
                  onChange={(v) => void toggle('pay-channels', r.id, v)}
                />
              ),
            },
          ]}
        />
      </Card>
      <Modal
        open={adding !== null}
        onCancel={() => setAdding(null)}
        onOk={() => void add()}
        okText="Thêm"
        cancelText="Hủy"
        title={adding === 'unit' ? 'Thêm đơn vị chi' : 'Thêm kênh chi'}
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Form.Item name="code" label="Mã" rules={[{ required: true, message: 'Nhập mã' }]}>
            <Input maxLength={32} placeholder={adding === 'unit' ? 'CT, CTVN, SVFB…' : 'CK6'} />
          </Form.Item>
          <Form.Item name="name" label="Tên" rules={[{ required: true, message: 'Nhập tên' }]}>
            <Input maxLength={150} />
          </Form.Item>
          {adding === 'channel' ? (
            <Form.Item name="transferFee" label="Phí chuyển mỗi lượt (đồng)" initialValue={0}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
          ) : null}
        </Form>
      </Modal>
    </Space>
  );
}
