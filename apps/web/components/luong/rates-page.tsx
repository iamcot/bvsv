'use client';

import { PlusOutlined } from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useState } from 'react';
import { useAuth } from '../auth-provider';
import { DateInput } from '../antd-inputs';
import { EmployeeSelect } from '../chung-chi/employee-select';
import { postJson, sendJson, useApi } from '../../lib/use-api';
import { fmtDate } from '../../lib/contracts';
import { PayrollGuard, vnd } from './common';

type Rate = {
  id: string;
  code: string;
  name: string;
  basis: 'monthly' | 'hourly';
  amount: number;
  standardHours: number;
  nightPercent: number;
  overtimePercent: number;
  isActive: boolean;
  note: string | null;
};
type Wage = {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  orgUnitName: string;
  rateCode: string;
  rateName: string;
  basis: 'monthly' | 'hourly';
  effectiveAmount: number;
  amountOverride: number | null;
  insured: boolean;
  fromDate: string;
  toDate: string | null;
};

const BASIS = { monthly: 'Theo tháng', hourly: 'Theo giờ' };

function RatesTab({ rates, reload }: { rates: Rate[]; reload: () => void }) {
  const { can } = useAuth();
  const { message } = App.useApp();
  const canWrite = can('payroll.write');
  const [open, setOpen] = useState<Rate | 'new' | null>(null);
  const [form] = Form.useForm();

  function show(r: Rate | 'new') {
    form.resetFields();
    if (r !== 'new') form.setFieldsValue(r);
    setOpen(r);
  }
  async function save() {
    const v = await form.validateFields();
    const body = {
      name: v.name.trim(),
      basis: v.basis,
      amount: v.amount,
      standardHours: v.standardHours,
      nightPercent: v.nightPercent,
      overtimePercent: v.overtimePercent,
      note: v.note?.trim() || null,
    };
    const err =
      open === 'new'
        ? (await postJson('/api/wage-rates', { code: v.code.trim(), ...body })).error
        : await sendJson('PATCH', `/api/wage-rates/${(open as Rate).id}`, body);
    if (err) return void message.error(err);
    message.success('Đã lưu');
    setOpen(null);
    reload();
  }
  async function toggle(r: Rate, isActive: boolean) {
    const err = await sendJson('PATCH', `/api/wage-rates/${r.id}`, { isActive });
    if (err) return void message.error(err);
    reload();
  }

  return (
    <>
      {canWrite ? (
        <Space style={{ marginBottom: 12 }}>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => show('new')}>
            Thêm mức lương
          </Button>
        </Space>
      ) : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<Rate>
          rowKey="id"
          size="middle"
          pagination={false}
          dataSource={rates}
          scroll={{ x: 900 }}
          columns={[
            { title: 'Mã', dataIndex: 'code' },
            { title: 'Tên mức', dataIndex: 'name' },
            { title: 'Hình thức', render: (_, r) => BASIS[r.basis] },
            {
              title: 'Mức',
              align: 'right',
              render: (_, r) => vnd(r.amount) + (r.basis === 'hourly' ? '/giờ' : '/tháng'),
            },
            { title: 'Giờ chuẩn', align: 'right', dataIndex: 'standardHours' },
            { title: 'Ca đêm +%', align: 'right', dataIndex: 'nightPercent' },
            { title: 'Làm thêm %', align: 'right', dataIndex: 'overtimePercent' },
            {
              title: 'Dùng',
              render: (_, r) => (
                <Switch checked={r.isActive} disabled={!canWrite} onChange={(v) => void toggle(r, v)} />
              ),
            },
            ...(canWrite
              ? [{ title: '', render: (_: unknown, r: Rate) => <a onClick={() => show(r)}>Sửa</a> }]
              : []),
          ]}
        />
      </Card>
      <Typography.Paragraph type="secondary" style={{ marginTop: 12 }}>
        Giờ chuẩn dùng chia mức tháng ra đơn giá giờ và tách giờ làm thêm (giờ vượt giờ chuẩn trả theo % làm
        thêm). Ca đêm: giờ đêm được cộng thêm % đơn giá giờ. Ngày lễ lấy hệ số ở lịch ngày lễ. Đổi mức không
        sửa đè mức cũ của nhân viên.
      </Typography.Paragraph>
      <Modal
        title={open === 'new' ? 'Thêm mức lương' : 'Sửa mức lương'}
        open={open !== null}
        onCancel={() => setOpen(null)}
        onOk={() => void save()}
        okText="Lưu"
        cancelText="Hủy"
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ basis: 'monthly', standardHours: 208, nightPercent: 30, overtimePercent: 150 }}
        >
          {open === 'new' ? (
            <Form.Item
              name="code"
              label="Mã"
              rules={[{ required: true, pattern: /^[A-Za-z0-9_.-]+$/, message: 'Chữ không dấu, số, - _ .' }]}
            >
              <Input maxLength={32} />
            </Form.Item>
          ) : null}
          <Form.Item name="name" label="Tên mức" rules={[{ required: true, message: 'Nhập tên' }]}>
            <Input maxLength={150} />
          </Form.Item>
          <Form.Item name="basis" label="Hình thức">
            <Select options={Object.entries(BASIS).map(([value, label]) => ({ value, label }))} />
          </Form.Item>
          <Form.Item
            name="amount"
            label="Mức (đồng: lương tháng, hoặc đơn giá giờ)"
            rules={[{ required: true }]}
          >
            <InputNumber min={0} step={100000} style={{ width: '100%' }} />
          </Form.Item>
          <Space>
            <Form.Item name="standardHours" label="Giờ chuẩn/tháng">
              <InputNumber min={1} max={744} />
            </Form.Item>
            <Form.Item name="nightPercent" label="Ca đêm cộng %">
              <InputNumber min={0} max={500} />
            </Form.Item>
            <Form.Item name="overtimePercent" label="Làm thêm %">
              <InputNumber min={0} max={1000} />
            </Form.Item>
          </Space>
          <Form.Item name="note" label="Ghi chú">
            <Input maxLength={300} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

function EmployeeWagesTab({ rates }: { rates: Rate[] }) {
  const { can } = useAuth();
  const { message } = App.useApp();
  const canWrite = can('payroll.write');
  const wages = useApi<Wage[]>('/api/employee-wages');
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();

  async function save() {
    const v = await form.validateFields();
    const { error } = await postJson('/api/employee-wages', {
      employeeId: v.employeeId,
      wageRateId: v.wageRateId,
      amountOverride: v.amountOverride ?? null,
      insured: v.insured,
      fromDate: v.fromDate,
    });
    if (error) return void message.error(error);
    message.success('Đã gán mức lương');
    setOpen(false);
    wages.reload();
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
            Gán mức lương cho nhân viên
          </Button>
        </Space>
      ) : null}
      {wages.error ? (
        <Alert type="error" showIcon message={wages.error} style={{ marginBottom: 12 }} />
      ) : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<Wage>
          rowKey="id"
          size="middle"
          loading={wages.loading}
          dataSource={wages.data ?? []}
          pagination={{ pageSize: 50, showSizeChanger: false }}
          scroll={{ x: 900 }}
          columns={[
            { title: 'Mã NV', dataIndex: 'employeeCode' },
            { title: 'Họ tên', dataIndex: 'employeeName' },
            { title: 'Đơn vị', dataIndex: 'orgUnitName' },
            { title: 'Mức', render: (_, w) => `${w.rateCode} · ${w.rateName}` },
            {
              title: 'Mức áp dụng',
              align: 'right',
              render: (_, w) => (
                <>
                  {vnd(w.effectiveAmount)}
                  {w.amountOverride !== null ? <Tag style={{ marginLeft: 6 }}>riêng</Tag> : null}
                </>
              ),
            },
            { title: 'BH', render: (_, w) => (w.insured ? 'Có' : 'Không') },
            { title: 'Từ ngày', render: (_, w) => fmtDate(w.fromDate) },
            {
              title: 'Đến ngày',
              render: (_, w) => (w.toDate ? fmtDate(w.toDate) : <Tag color="green">Đang áp dụng</Tag>),
            },
          ]}
        />
      </Card>
      <Modal
        title="Gán mức lương cho nhân viên"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => void save()}
        okText="Lưu"
        cancelText="Hủy"
        destroyOnHidden
      >
        <Form form={form} layout="vertical" initialValues={{ insured: true }}>
          <Form.Item
            name="employeeId"
            label="Nhân viên"
            rules={[{ required: true, message: 'Chọn nhân viên' }]}
          >
            <EmployeeSelect />
          </Form.Item>
          <Form.Item name="wageRateId" label="Mức lương" rules={[{ required: true, message: 'Chọn mức' }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={rates
                .filter((r) => r.isActive)
                .map((r) => ({ value: r.id, label: `${r.code} · ${r.name} (${vnd(r.amount)})` }))}
            />
          </Form.Item>
          <Form.Item name="amountOverride" label="Mức riêng (nếu thỏa thuận khác danh mục)">
            <InputNumber min={0} step={100000} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="insured" label="Đóng bảo hiểm" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item
            name="fromDate"
            label="Áp dụng từ ngày"
            extra="Mức đang áp dụng được đóng vào ngày trước đó"
            rules={[{ required: true, message: 'Chọn ngày' }]}
          >
            <DateInputField />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

function DateInputField({ value, onChange }: { value?: string; onChange?: (v: string) => void }) {
  return <DateInput value={value ?? ''} onChange={(v) => onChange?.(v)} />;
}

/** Danh mục mức lương và mức lương từng nhân viên (nhóm 08). */
export function RatesPage() {
  const rates = useApi<Rate[]>('/api/wage-rates');
  return (
    <PayrollGuard>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Danh mục mức lương
      </Typography.Title>
      <Tabs
        destroyOnHidden
        items={[
          {
            key: 'rates',
            label: 'Danh mục',
            children: <RatesTab rates={rates.data ?? []} reload={rates.reload} />,
          },
          {
            key: 'emp',
            label: 'Mức lương nhân viên',
            children: <EmployeeWagesTab rates={rates.data ?? []} />,
          },
        ]}
      />
    </PayrollGuard>
  );
}
