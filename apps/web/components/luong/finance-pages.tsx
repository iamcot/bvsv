'use client';

import { DownloadOutlined, PlusOutlined } from '@ant-design/icons';
import { COST_GROUP_LABEL, type CostGroups } from '@bvsv/shared';
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useState } from 'react';
import { useAuth } from '../auth-provider';
import { downloadFile, postJson, sendJson, useApi } from '../../lib/use-api';
import { monthRange } from '../../lib/report';
import { useWorkUnit } from '../work-unit';
import { MonthBar, PayrollGuard, pct, thisMonth, vnd } from './common';

type SiteRow = {
  siteId: string;
  siteCode: string;
  siteName: string;
  customerName: string;
  orgUnitName: string;
  revenue: number;
  pendingRevenue: number;
  costs: CostGroups;
  cost: number;
  profit: number;
  margin: number | null;
  hours: number;
  payroll: 'none' | 'draft' | 'approved';
};
type Overview = {
  month: string;
  rows: SiteRow[];
  totals: {
    revenue: number;
    pendingRevenue: number;
    costs: CostGroups;
    cost: number;
    profit: number;
    margin: number | null;
  };
  payrollRuns: { draft: number; approved: number };
};

const PAYROLL_TAG = {
  none: <Tag>Chưa có bảng lương</Tag>,
  draft: <Tag color="gold">Lương nháp</Tag>,
  approved: <Tag color="green">Lương đã duyệt</Tag>,
};
const profitColor = (v: number) => (v < 0 ? { color: '#cf1322' } : undefined);

function useOverview(month: string) {
  const { scoped } = useWorkUnit();
  return useApi<Overview>(scoped(`/api/finance/overview?month=${month}`));
}

function PayrollNote({ o }: { o: Overview | null }) {
  if (!o || o.payrollRuns.draft + o.payrollRuns.approved === 0)
    return (
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Tháng này chưa có bảng lương: chi phí nhân công đang là 0. Tính ở Lương và phụ cấp."
      />
    );
  if (o.payrollRuns.draft)
    return (
      <Alert
        type="warning"
        showIcon
        style={{ marginBottom: 16 }}
        message={`${o.payrollRuns.draft} bảng lương còn nháp: chi phí là số ước tính, chưa chốt.`}
      />
    );
  return null;
}

/** Doanh thu theo mục tiêu: từ biên bản nghiệm thu đã duyệt trở lên (chưa VAT). */
export function RevenuePage() {
  const [month, setMonth] = useState(thisMonth());
  const o = useOverview(month);
  const d = o.data;
  return (
    <PayrollGuard>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Doanh thu theo mục tiêu
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        Lấy từ biên bản nghiệm thu đã duyệt, xác nhận hoặc đã chuyển kế toán; biên bản còn nháp hiện riêng,
        chưa tính vào doanh thu.
      </Typography.Paragraph>
      <MonthBar month={month} setMonth={setMonth} />
      {o.error ? <Alert type="error" showIcon message={o.error} style={{ marginBottom: 16 }} /> : null}
      <Space size="large" wrap style={{ marginBottom: 16 }}>
        <Statistic title="Doanh thu (chưa VAT)" value={vnd(d?.totals.revenue ?? 0)} />
        <Statistic title="Biên bản nháp (chưa tính)" value={vnd(d?.totals.pendingRevenue ?? 0)} />
        <Statistic title="Mục tiêu có doanh thu" value={d?.rows.filter((r) => r.revenue > 0).length ?? 0} />
      </Space>
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<SiteRow>
          rowKey="siteId"
          size="middle"
          loading={o.loading}
          dataSource={(d?.rows ?? []).filter((r) => r.revenue || r.pendingRevenue)}
          pagination={{ pageSize: 50, showSizeChanger: false }}
          scroll={{ x: 800 }}
          columns={[
            { title: 'Mục tiêu', render: (_, r) => `${r.siteCode} · ${r.siteName}` },
            { title: 'Khách hàng', dataIndex: 'customerName' },
            { title: 'Chi nhánh', dataIndex: 'orgUnitName' },
            {
              title: 'Doanh thu',
              align: 'right',
              sorter: (a, b) => a.revenue - b.revenue,
              render: (_, r) => vnd(r.revenue),
            },
            {
              title: 'Nháp',
              align: 'right',
              render: (_, r) => (r.pendingRevenue ? vnd(r.pendingRevenue) : '—'),
            },
          ]}
        />
      </Card>
    </PayrollGuard>
  );
}

/** Chi phí nhân công và chi phí khác theo mục tiêu; nhập tay trang bị, quản lý, khác. */
export function LaborCostPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const [month, setMonth] = useState(thisMonth());
  const o = useOverview(month);
  const { scoped } = useWorkUnit();
  const costs = useApi<
    {
      id: string;
      siteId: string;
      siteCode: string;
      siteName: string;
      category: string;
      amount: number;
      note: string | null;
    }[]
  >(scoped(`/api/site-costs?month=${month}`));
  const canWrite = can('payroll.write');
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const d = o.data;
  const settings = useApi<{ managementPerGuard: number }>('/api/finance/settings');
  const [perGuard, setPerGuard] = useState<number | null>(null);
  const perGuardValue = perGuard ?? settings.data?.managementPerGuard ?? 0;
  async function savePerGuard() {
    const err = await sendJson('PATCH', '/api/finance/settings', { managementPerGuard: perGuardValue });
    if (err) return void message.error(err);
    message.success('Đã lưu');
    setPerGuard(null);
    settings.reload();
    o.reload();
  }
  const groups = Object.keys(COST_GROUP_LABEL) as (keyof CostGroups)[];

  async function save() {
    const v = await form.validateFields();
    const { error } = await postJson('/api/site-costs', {
      siteId: v.siteId,
      month,
      category: v.category,
      amount: v.amount,
      note: v.note?.trim() || null,
    });
    if (error) return void message.error(error);
    setOpen(false);
    o.reload();
    costs.reload();
  }
  async function remove(id: string) {
    const err = await sendJson('DELETE', `/api/site-costs/${id}`);
    if (err) return void message.error(err);
    o.reload();
    costs.reload();
  }
  return (
    <PayrollGuard>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Chi phí nhân công
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        Lương, phụ cấp, bảo hiểm doanh nghiệp lấy từ bảng lương và chia theo giờ công tại từng mục tiêu. Trang
        bị, đồng phục, chi phí quản lý và khoản khác nhập tay theo mục tiêu và tháng.
      </Typography.Paragraph>
      <MonthBar month={month} setMonth={setMonth}>
        {canWrite ? (
          <Button
            icon={<PlusOutlined />}
            onClick={() => {
              form.resetFields();
              setOpen(true);
            }}
          >
            Nhập chi phí
          </Button>
        ) : null}
      </MonthBar>
      <PayrollNote o={d} />
      {o.error ? <Alert type="error" showIcon message={o.error} style={{ marginBottom: 16 }} /> : null}
      <Space style={{ marginBottom: 12 }} wrap>
        Chi phí quản lý mỗi bảo vệ mỗi tháng:
        <InputNumber
          min={0}
          step={50000}
          value={perGuardValue}
          disabled={!canWrite}
          onChange={(v) => setPerGuard(v ?? 0)}
          style={{ width: 160 }}
        />
        {canWrite && perGuard !== null ? (
          <Button size="small" type="primary" onClick={() => void savePerGuard()}>
            Lưu
          </Button>
        ) : null}
      </Space>
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<SiteRow>
          rowKey="siteId"
          size="middle"
          loading={o.loading}
          dataSource={(d?.rows ?? []).filter((r) => r.cost > 0)}
          pagination={{ pageSize: 50, showSizeChanger: false }}
          scroll={{ x: 1100 }}
          summary={() =>
            d ? (
              <Table.Summary.Row>
                <Table.Summary.Cell index={0}>
                  <b>Tổng</b>
                </Table.Summary.Cell>
                <Table.Summary.Cell index={1} />
                {groups.map((g, i) => (
                  <Table.Summary.Cell key={g} index={i + 2} align="right">
                    <b>{vnd(d.totals.costs[g])}</b>
                  </Table.Summary.Cell>
                ))}
                <Table.Summary.Cell index={groups.length + 2} align="right">
                  <b>{vnd(d.totals.cost)}</b>
                </Table.Summary.Cell>
              </Table.Summary.Row>
            ) : null
          }
          columns={[
            { title: 'Mục tiêu', fixed: 'left', render: (_, r) => `${r.siteCode} · ${r.siteName}` },
            { title: 'Lương', align: 'right', render: (_, r) => PAYROLL_TAG[r.payroll] },
            ...groups.map((g) => ({
              title: COST_GROUP_LABEL[g],
              align: 'right' as const,
              render: (_: unknown, r: SiteRow) => vnd(r.costs[g]),
            })),
            {
              title: 'Tổng chi phí',
              align: 'right',
              sorter: (a, b) => a.cost - b.cost,
              render: (_, r) => <b>{vnd(r.cost)}</b>,
            },
          ]}
        />
      </Card>
      <OfficePanel month={month} canWrite={canWrite} onChanged={o.reload} />
      <Typography.Title level={5} style={{ marginTop: 20 }}>
        Chi phí nhập tay tháng này
      </Typography.Title>
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={costs.data ?? []}
          locale={{ emptyText: 'Chưa có khoản nhập tay' }}
          columns={[
            { title: 'Mục tiêu', render: (_, r) => `${r.siteCode} · ${r.siteName}` },
            { title: 'Nhóm', render: (_, r) => COST_GROUP_LABEL[r.category as keyof CostGroups] },
            { title: 'Số tiền', align: 'right', render: (_, r) => vnd(r.amount) },
            { title: 'Ghi chú', dataIndex: 'note' },
            ...(canWrite
              ? [
                  {
                    title: '',
                    fixed: 'right' as const,
                    render: (_: unknown, r: { id: string }) => (
                      <Popconfirm title="Xóa khoản này?" onConfirm={() => void remove(r.id)}>
                        <a>Xóa</a>
                      </Popconfirm>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Card>
      <Modal
        title={`Nhập chi phí tháng ${month}`}
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => void save()}
        okText="Lưu"
        cancelText="Hủy"
        destroyOnHidden
      >
        <Form form={form} layout="vertical" initialValues={{ category: 'equipment' }}>
          <Form.Item name="siteId" label="Mục tiêu" rules={[{ required: true, message: 'Chọn mục tiêu' }]}>
            <SiteSearch />
          </Form.Item>
          <Form.Item name="category" label="Nhóm chi phí">
            <Select
              options={(['equipment', 'management', 'other'] as const).map((k) => ({
                value: k,
                label: COST_GROUP_LABEL[k],
              }))}
            />
          </Form.Item>
          <Form.Item name="amount" label="Số tiền" rules={[{ required: true }]}>
            <InputNumber min={0} step={100000} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú">
            <Input maxLength={300} />
          </Form.Item>
        </Form>
      </Modal>
    </PayrollGuard>
  );
}

type OfficeRow = { orgUnitId: string; name: string; amount: number; payrollEmployees: number };

/** Chi phí văn phòng thực tế của chi nhánh trong tháng, chia đều cho bảo vệ của chi nhánh rồi theo giờ công tại mục tiêu. */
function OfficePanel({
  month,
  canWrite,
  onChanged,
}: {
  month: string;
  canWrite: boolean;
  onChanged: () => void;
}) {
  const { message } = App.useApp();
  const { scoped } = useWorkUnit();
  const list = useApi<OfficeRow[]>(scoped(`/api/office-costs?month=${month}`));
  const [draft, setDraft] = useState<Record<string, number>>({});
  async function save(r: OfficeRow) {
    const err = await sendJson('PUT', '/api/office-costs', {
      orgUnitId: r.orgUnitId,
      month,
      amount: draft[r.orgUnitId] ?? r.amount,
    });
    if (err) return void message.error(err);
    message.success('Đã lưu');
    setDraft((d) => {
      const { [r.orgUnitId]: _drop, ...rest } = d;
      return rest;
    });
    list.reload();
    onChanged();
  }
  return (
    <>
      <Typography.Title level={5} style={{ marginTop: 20 }}>
        Chi phí văn phòng chi nhánh (lương, bảo hiểm, phụ cấp văn phòng thực tế)
      </Typography.Title>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
        Nhập tổng của chi nhánh trong tháng; hệ thống chia đều cho số bảo vệ có công của chi nhánh (theo bảng
        lương), rồi chia theo giờ công tại từng mục tiêu. Cần tính bảng lương của chi nhánh trước.
      </Typography.Paragraph>
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<OfficeRow>
          rowKey="orgUnitId"
          size="small"
          pagination={false}
          loading={list.loading}
          dataSource={list.data ?? []}
          columns={[
            { title: 'Chi nhánh', dataIndex: 'name' },
            { title: 'Bảo vệ có công', dataIndex: 'payrollEmployees', align: 'right' },
            {
              title: 'Chi phí văn phòng tháng',
              align: 'right',
              render: (_, r) => (
                <Space>
                  <InputNumber
                    min={0}
                    step={1000000}
                    disabled={!canWrite}
                    value={draft[r.orgUnitId] ?? r.amount}
                    onChange={(v) => setDraft((d) => ({ ...d, [r.orgUnitId]: v ?? 0 }))}
                    style={{ width: 170 }}
                  />
                  {canWrite && draft[r.orgUnitId] !== undefined ? (
                    <Button size="small" type="primary" onClick={() => void save(r)}>
                      Lưu
                    </Button>
                  ) : null}
                </Space>
              ),
            },
            {
              title: 'Mỗi bảo vệ',
              align: 'right',
              render: (_, r) => (r.payrollEmployees ? vnd(r.amount / r.payrollEmployees) : '—'),
            },
          ]}
        />
      </Card>
    </>
  );
}

/** Chọn mục tiêu theo tìm kiếm (API đã lọc theo phạm vi quyền). */
function SiteSearch({ value, onChange }: { value?: string; onChange?: (v: string) => void }) {
  const [q, setQ] = useState('');
  const res = useApi<{ items: { id: string; code: string; name: string }[] }>(
    `/api/sites?pageSize=30&q=${encodeURIComponent(q)}`,
  );
  return (
    <Select
      showSearch
      filterOption={false}
      value={value}
      onChange={onChange}
      onSearch={setQ}
      placeholder="Gõ mã hoặc tên mục tiêu"
      options={(res.data?.items ?? []).map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }))}
    />
  );
}

type ContractRow = {
  contractId: string;
  number: string;
  customerName: string;
  orgUnitName: string;
  revenue: number;
  pendingRevenue: number;
  cost: number;
  profit: number;
  margin: number | null;
  sites: number;
};

/** Phân tích hiệu quả hợp đồng: doanh thu, chi phí, lợi nhuận quản trị, lỗ nằm đầu danh sách. */
export function ContractEfficiencyPage() {
  const [month, setMonth] = useState(thisMonth());
  const { scoped } = useWorkUnit();
  const [from, to] = monthRange(month);
  const res = useApi<ContractRow[]>(scoped(`/api/finance/contracts?from=${from}&to=${to}`));
  const rows = [...(res.data ?? [])].sort((a, b) => (a.margin ?? 9) - (b.margin ?? 9));
  const loss = rows.filter((r) => r.profit < 0).length;
  const sum = (f: (r: ContractRow) => number) => rows.reduce((n, r) => n + f(r), 0);
  return (
    <PayrollGuard>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Phân tích hiệu quả hợp đồng
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        Chi phí của mục tiêu chia cho các hợp đồng theo tỷ lệ doanh thu nghiệm thu. Hợp đồng lỗ hoặc biên mỏng
        nằm đầu danh sách.
      </Typography.Paragraph>
      <MonthBar month={month} setMonth={setMonth} />
      {res.error ? <Alert type="error" showIcon message={res.error} style={{ marginBottom: 16 }} /> : null}
      <Space size="large" wrap style={{ marginBottom: 16 }}>
        <Statistic title="Hợp đồng có nghiệm thu" value={rows.length} />
        <Statistic title="Doanh thu" value={vnd(sum((r) => r.revenue))} />
        <Statistic title="Chi phí" value={vnd(sum((r) => r.cost))} />
        <Statistic
          title="Lợi nhuận quản trị"
          value={vnd(sum((r) => r.profit))}
          valueStyle={profitColor(sum((r) => r.profit))}
        />
        <Statistic title="Hợp đồng lỗ" value={loss} valueStyle={loss ? { color: '#cf1322' } : undefined} />
      </Space>
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<ContractRow>
          rowKey="contractId"
          size="middle"
          loading={res.loading}
          dataSource={rows}
          pagination={{ pageSize: 50, showSizeChanger: false }}
          scroll={{ x: 900 }}
          columns={[
            { title: 'Số hợp đồng', dataIndex: 'number' },
            { title: 'Khách hàng', dataIndex: 'customerName' },
            { title: 'Chi nhánh', dataIndex: 'orgUnitName' },
            { title: 'Mục tiêu', dataIndex: 'sites', align: 'right' },
            { title: 'Doanh thu', align: 'right', render: (_, r) => vnd(r.revenue) },
            { title: 'Chi phí', align: 'right', render: (_, r) => vnd(r.cost) },
            {
              title: 'Lợi nhuận',
              align: 'right',
              render: (_, r) => <span style={profitColor(r.profit)}>{vnd(r.profit)}</span>,
            },
            {
              title: 'Biên',
              align: 'right',
              render: (_, r) =>
                r.margin === null ? (
                  '—'
                ) : (
                  <Tag color={r.margin < 0 ? 'red' : r.margin < 0.1 ? 'orange' : 'green'}>
                    {pct(r.margin)}
                  </Tag>
                ),
            },
          ]}
        />
      </Card>
    </PayrollGuard>
  );
}

/** Xuất dữ liệu tính lương ra Excel cho kế toán. */
export function PayrollExportPage() {
  const { message } = App.useApp();
  const { scoped } = useWorkUnit();
  const [month, setMonth] = useState(thisMonth());
  const o = useOverview(month);
  return (
    <PayrollGuard>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Xuất dữ liệu tính lương
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        File Excel gồm bảng lương từng nhân viên (kèm trạng thái nháp/đã duyệt) và chi phí, lợi nhuận theo mục
        tiêu. Dùng để kế toán đối chiếu và hạch toán.
      </Typography.Paragraph>
      <MonthBar month={month} setMonth={setMonth}>
        <Button
          type="primary"
          icon={<DownloadOutlined />}
          onClick={async () => {
            const err = await downloadFile(
              scoped(`/api/payroll/export?month=${month}`),
              `du-lieu-tinh-luong-${month}.xlsx`,
            );
            if (err) message.error(err);
          }}
        >
          Tải Excel
        </Button>
      </MonthBar>
      {o.data ? (
        o.data.payrollRuns.draft ? (
          <Alert
            type="warning"
            showIcon
            message={`${o.data.payrollRuns.draft} bảng lương còn nháp; file sẽ ghi rõ "Nháp" ở cột Trạng thái.`}
          />
        ) : o.data.payrollRuns.approved ? (
          <Alert type="success" showIcon message={`${o.data.payrollRuns.approved} bảng lương đã duyệt.`} />
        ) : (
          <Alert type="info" showIcon message="Tháng này chưa có bảng lương." />
        )
      ) : null}
    </PayrollGuard>
  );
}
