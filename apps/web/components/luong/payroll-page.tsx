'use client';

import { useSearchParams } from 'next/navigation';
import { useBadgeTab, withCount } from '../badges';
import {
  CheckOutlined,
  DownloadOutlined,
  PlusOutlined,
  ReloadOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useState } from 'react';
import { useAuth } from '../auth-provider';
import { DateInput, Seg } from '../antd-inputs';
import { EmployeeSelect } from '../chung-chi/employee-select';
import { fmtDate } from '../../lib/contracts';
import { downloadFile, postJson, sendJson, useApi } from '../../lib/use-api';
import { useWorkUnit } from '../work-unit';
import { hours, MonthBar, PayrollGuard, thisMonth, vnd } from './common';

type Run = {
  id: string;
  month: string;
  status: 'draft' | 'approved';
  orgUnitId: string;
  orgUnitName: string;
  unlockedDays: number;
  employees: number;
  gross: number;
  net: number;
  employerInsurance: number;
};
type Line = {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  basis: 'monthly' | 'hourly';
  rateAmount: number;
  workDays: number;
  workedHours: number;
  nightHours: number;
  basePay: number;
  overtimePay: number;
  nightPay: number;
  holidayPay: number;
  allowance: number;
  gross: number;
  employeeInsurance: number;
  employerInsurance: number;
  deduction: number;
  deductionNote: string | null;
  net: number;
  warnings: string[];
};
type RunDetail = {
  id: string;
  month: string;
  status: 'draft' | 'approved';
  orgUnit: { name: string } | null;
  unlockedDays: number;
  lines: Line[];
  totals: {
    employees: number;
    gross: number;
    net: number;
    employeeInsurance: number;
    employerInsurance: number;
    noWage: number;
  };
};

function RunDrawer({ id, onClose, reloadList }: { id: string; onClose: () => void; reloadList: () => void }) {
  const { can } = useAuth();
  const { message } = App.useApp();
  const canWrite = can('payroll.write');
  const run = useApi<RunDetail>(`/api/payroll/runs/${id}`);
  const [edit, setEdit] = useState<Line | null>(null);
  const [form] = Form.useForm();
  const d = run.data;

  async function act(path: string, ok: string) {
    const { error } = await postJson(`/api/payroll/runs/${id}/${path}`, {});
    if (error) return void message.error(error);
    message.success(ok);
    run.reload();
    reloadList();
  }
  async function saveDeduction() {
    if (!edit) return;
    const v = await form.validateFields();
    const err = await sendJson('PATCH', `/api/payroll/lines/${edit.id}`, {
      deduction: v.deduction ?? 0,
      deductionNote: v.deductionNote?.trim() || null,
    });
    if (err) return void message.error(err);
    setEdit(null);
    run.reload();
    reloadList();
  }
  return (
    <Drawer
      open
      width={1100}
      onClose={onClose}
      title={d ? `Bảng lương ${d.month} · ${d.orgUnit?.name ?? ''}` : 'Bảng lương'}
      extra={
        d && canWrite ? (
          d.status === 'draft' ? (
            <Popconfirm
              title="Duyệt bảng lương?"
              description="Bảng đã duyệt không tính lại được, trừ khi mở lại."
              onConfirm={() => void act('approve', 'Đã duyệt bảng lương')}
            >
              <Button type="primary" icon={<CheckOutlined />}>
                Duyệt
              </Button>
            </Popconfirm>
          ) : (
            <Button icon={<UndoOutlined />} onClick={() => void act('reopen', 'Đã mở lại bảng lương')}>
              Mở lại
            </Button>
          )
        ) : null
      }
    >
      {run.error ? <Alert type="error" showIcon message={run.error} style={{ marginBottom: 12 }} /> : null}
      {d ? (
        <>
          <Space size="large" wrap style={{ marginBottom: 12 }}>
            <Statistic title="Nhân viên" value={d.totals.employees} />
            <Statistic title="Tổng thu nhập" value={vnd(d.totals.gross)} />
            <Statistic title="Thực nhận (ước tính)" value={vnd(d.totals.net)} />
            <Statistic title="BH doanh nghiệp" value={vnd(d.totals.employerInsurance)} />
            <Tag color={d.status === 'approved' ? 'green' : 'gold'}>
              {d.status === 'approved' ? 'Đã duyệt' : 'Nháp'}
            </Tag>
          </Space>
          {d.unlockedDays ? (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 12 }}
              message={`Còn ${d.unlockedDays} ngày công chưa khóa: chưa duyệt được.`}
            />
          ) : null}
          {d.totals.noWage ? (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 12 }}
              message={`${d.totals.noWage} nhân viên chưa có mức lương (lương = 0). Gán ở Danh mục mức lương rồi tính lại.`}
            />
          ) : null}
          <Table<Line>
            rowKey="id"
            size="small"
            dataSource={d.lines}
            pagination={{ pageSize: 50, showSizeChanger: false }}
            scroll={{ x: 1300 }}
            columns={[
              { title: 'Mã NV', dataIndex: 'employeeCode', fixed: 'left' },
              { title: 'Họ tên', dataIndex: 'employeeName', fixed: 'left' },
              {
                title: 'Giờ công',
                dataIndex: 'workedHours',
                align: 'right',
                render: (v: number) => hours(v),
              },
              { title: 'Lương cơ bản', dataIndex: 'basePay', align: 'right', render: (v: number) => vnd(v) },
              { title: 'Làm thêm', dataIndex: 'overtimePay', align: 'right', render: (v: number) => vnd(v) },
              { title: 'Đêm', dataIndex: 'nightPay', align: 'right', render: (v: number) => vnd(v) },
              { title: 'Lễ', dataIndex: 'holidayPay', align: 'right', render: (v: number) => vnd(v) },
              { title: 'Phụ cấp', dataIndex: 'allowance', align: 'right', render: (v: number) => vnd(v) },
              {
                title: 'Tổng thu nhập',
                dataIndex: 'gross',
                align: 'right',
                render: (v: number) => <b>{vnd(v)}</b>,
              },
              {
                title: 'BH NLĐ',
                dataIndex: 'employeeInsurance',
                align: 'right',
                render: (v: number) => vnd(v),
              },
              {
                title: 'Khoản trừ',
                align: 'right',
                render: (_, l) =>
                  canWrite && d.status === 'draft' ? (
                    <a
                      onClick={() => {
                        form.setFieldsValue({ deduction: l.deduction, deductionNote: l.deductionNote ?? '' });
                        setEdit(l);
                      }}
                    >
                      {vnd(l.deduction)}
                    </a>
                  ) : (
                    vnd(l.deduction)
                  ),
              },
              {
                title: 'Thực nhận',
                dataIndex: 'net',
                align: 'right',
                render: (v: number) => <b>{vnd(v)}</b>,
              },
              {
                title: 'Cảnh báo',
                render: (_, l) =>
                  l.warnings.map((w) => (
                    <Tag key={w} color="orange">
                      {w}
                    </Tag>
                  )),
              },
            ]}
          />
          <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
            Ước tính từ công ngày: chưa gồm thuế TNCN và các khoản kế toán tự tính. Bảo hiểm tính trên lương
            tháng theo tỷ lệ cấu hình (mặc định người lao động 10,5%, doanh nghiệp 21,5%).
          </Typography.Paragraph>
        </>
      ) : null}
      <Modal
        title={edit ? `Khoản trừ · ${edit.employeeName}` : ''}
        open={edit !== null}
        onCancel={() => setEdit(null)}
        onOk={() => void saveDeduction()}
        okText="Lưu"
        cancelText="Hủy"
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Form.Item name="deduction" label="Số tiền (tạm ứng, hoàn ứng…)">
            <InputNumber min={0} step={50000} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="deductionNote" label="Ghi chú">
            <Input maxLength={300} />
          </Form.Item>
        </Form>
      </Modal>
    </Drawer>
  );
}

function RunsTab() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const { scoped } = useWorkUnit();
  const [month, setMonth] = useState(thisMonth());
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const runs = useApi<Run[]>(scoped(`/api/payroll/runs?month=${month}`));
  const qFilter = useSearchParams().get('filter');
  const [onlyDraft, setOnlyDraft] = useState(qFilter === 'draft');
  useEffect(() => {
    if (qFilter) setOnlyDraft(qFilter === 'draft');
  }, [qFilter]);
  const nDraft = useBadgeTab('draft');
  const canWrite = can('payroll.write');

  async function computeAll() {
    setBusy(true);
    const { data, error } = await postJson<{ computed: number; skippedApproved: number }>(
      '/api/payroll/runs/compute-all',
      { month },
    );
    setBusy(false);
    if (error) return void message.error(error);
    message.success(
      `Đã tính ${data?.computed ?? 0} bảng lương` +
        (data?.skippedApproved ? ` (bỏ qua ${data.skippedApproved} bảng đã duyệt)` : ''),
    );
    runs.reload();
  }
  async function recompute(r: Run) {
    const { error } = await postJson('/api/payroll/runs', { month, orgUnitId: r.orgUnitId });
    if (error) return void message.error(error);
    message.success('Đã tính lại');
    runs.reload();
  }
  return (
    <>
      <div className="mb-3">
        <Seg
          value={onlyDraft ? 'draft' : 'all'}
          onChange={(v) => setOnlyDraft(v === 'draft')}
          options={[
            ['all', 'Tất cả'],
            ['draft', withCount('Bảng nháp chưa chốt', nDraft)],
          ]}
        />
      </div>
      <MonthBar month={month} setMonth={setMonth}>
        {canWrite ? (
          <Button type="primary" icon={<ReloadOutlined />} loading={busy} onClick={() => void computeAll()}>
            Tính bảng lương cả phạm vi
          </Button>
        ) : null}
      </MonthBar>
      {runs.error ? <Alert type="error" showIcon message={runs.error} style={{ marginBottom: 12 }} /> : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<Run>
          rowKey="id"
          size="middle"
          loading={runs.loading}
          dataSource={(runs.data ?? []).filter((r) => !onlyDraft || r.status === 'draft')}
          pagination={false}
          locale={{ emptyText: 'Chưa có bảng lương tháng này. Bấm "Tính bảng lương cả phạm vi".' }}
          columns={[
            { title: 'Chi nhánh', dataIndex: 'orgUnitName' },
            { title: 'Nhân viên', dataIndex: 'employees', align: 'right' },
            { title: 'Tổng thu nhập', align: 'right', render: (_, r) => vnd(r.gross) },
            { title: 'Thực nhận', align: 'right', render: (_, r) => vnd(r.net) },
            { title: 'BH doanh nghiệp', align: 'right', render: (_, r) => vnd(r.employerInsurance) },
            {
              title: 'Trạng thái',
              render: (_, r) =>
                r.status === 'approved' ? (
                  <Tag color="green">Đã duyệt</Tag>
                ) : (
                  <Space size={4}>
                    <Tag color="gold">Nháp</Tag>
                    {r.unlockedDays ? <Tag color="orange">{r.unlockedDays} ngày chưa khóa</Tag> : null}
                  </Space>
                ),
            },
            {
              title: '',
              fixed: 'right' as const,
              render: (_, r) => (
                <Space>
                  <a onClick={() => setOpenId(r.id)}>Xem</a>
                  {canWrite && r.status === 'draft' ? (
                    <a onClick={() => void recompute(r)}>Tính lại</a>
                  ) : null}
                </Space>
              ),
            },
          ]}
        />
      </Card>
      {openId ? <RunDrawer id={openId} onClose={() => setOpenId(null)} reloadList={runs.reload} /> : null}
      <Space style={{ marginTop: 12 }}>
        <Button
          icon={<DownloadOutlined />}
          onClick={async () => {
            const err = await downloadFile(
              scoped(`/api/payroll/export?month=${month}`),
              `du-lieu-tinh-luong-${month}.xlsx`,
            );
            if (err) message.error(err);
          }}
        >
          Xuất Excel tháng này
        </Button>
      </Space>
    </>
  );
}

type Allowance = {
  id: string;
  employeeCode: string;
  employeeName: string;
  name: string;
  amount: number;
  fromDate: string;
  toDate: string | null;
};

function AllowancesTab() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const canWrite = can('payroll.write');
  const list = useApi<Allowance[]>('/api/employee-allowances');
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  async function save() {
    const v = await form.validateFields();
    const { error } = await postJson('/api/employee-allowances', {
      employeeId: v.employeeId,
      name: v.name.trim(),
      amount: v.amount,
      fromDate: v.fromDate,
      toDate: v.toDate || null,
    });
    if (error) return void message.error(error);
    setOpen(false);
    list.reload();
  }
  async function stop(a: Allowance) {
    const err = await sendJson('PATCH', `/api/employee-allowances/${a.id}`, {
      toDate: new Date().toISOString().slice(0, 10),
    });
    if (err) return void message.error(err);
    list.reload();
  }
  async function remove(a: Allowance) {
    const err = await sendJson('DELETE', `/api/employee-allowances/${a.id}`);
    if (err) return void message.error(err);
    list.reload();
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
            Thêm phụ cấp
          </Button>
        </Space>
      ) : null}
      {list.error ? <Alert type="error" showIcon message={list.error} style={{ marginBottom: 12 }} /> : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<Allowance>
          rowKey="id"
          size="middle"
          loading={list.loading}
          dataSource={list.data ?? []}
          pagination={{ pageSize: 50, showSizeChanger: false }}
          columns={[
            { title: 'Mã NV', dataIndex: 'employeeCode' },
            { title: 'Họ tên', dataIndex: 'employeeName' },
            { title: 'Phụ cấp', dataIndex: 'name' },
            { title: 'Số tiền/tháng', align: 'right', render: (_, a) => vnd(a.amount) },
            { title: 'Từ ngày', render: (_, a) => fmtDate(a.fromDate) },
            {
              title: 'Đến ngày',
              render: (_, a) => (a.toDate ? fmtDate(a.toDate) : <Tag color="green">Đang hưởng</Tag>),
            },
            ...(canWrite
              ? [
                  {
                    title: '',
                    fixed: 'right' as const,
                    render: (_: unknown, a: Allowance) => (
                      <Space>
                        {!a.toDate ? <a onClick={() => void stop(a)}>Dừng từ hôm nay</a> : null}
                        <Popconfirm title="Xóa phụ cấp này?" onConfirm={() => void remove(a)}>
                          <a>Xóa</a>
                        </Popconfirm>
                      </Space>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Card>
      <Modal
        title="Thêm phụ cấp"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => void save()}
        okText="Lưu"
        cancelText="Hủy"
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="employeeId"
            label="Nhân viên"
            rules={[{ required: true, message: 'Chọn nhân viên' }]}
          >
            <EmployeeSelect />
          </Form.Item>
          <Form.Item
            name="name"
            label="Tên phụ cấp (chức vụ, xăng xe, độc hại…)"
            rules={[{ required: true, message: 'Nhập tên' }]}
          >
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item name="amount" label="Số tiền mỗi tháng" rules={[{ required: true }]}>
            <InputNumber min={0} step={50000} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="fromDate" label="Từ ngày" rules={[{ required: true, message: 'Chọn ngày' }]}>
            <Df />
          </Form.Item>
          <Form.Item name="toDate" label="Đến ngày (bỏ trống nếu chưa kết thúc)">
            <Df allowClear />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
function Df({
  value,
  onChange,
  allowClear,
}: {
  value?: string;
  onChange?: (v: string) => void;
  allowClear?: boolean;
}) {
  return <DateInput value={value ?? ''} onChange={(v) => onChange?.(v)} allowClear={allowClear} />;
}

/** Bảng lương ước tính theo chi nhánh-tháng (nháp → duyệt) và phụ cấp cố định của nhân viên. */
export function PayrollPage({ initial = 'runs' }: { initial?: 'runs' | 'allowances' }) {
  return (
    <PayrollGuard>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Lương và phụ cấp
      </Typography.Title>
      <Tabs
        defaultActiveKey={initial}
        destroyOnHidden
        items={[
          { key: 'runs', label: 'Bảng lương', children: <RunsTab /> },
          { key: 'allowances', label: 'Phụ cấp nhân viên', children: <AllowancesTab /> },
        ]}
      />
    </PayrollGuard>
  );
}
