'use client';

import { PlusOutlined } from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Segmented,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { useAuth } from '../../../../components/auth-provider';
import { fmtDate, vnd, type ContractRow } from '../../../../lib/contracts';
import { postJson, sendJson, useApi } from '../../../../lib/use-api';

type Receipt = {
  id: string;
  amount: number;
  receivedOn: string;
  voucherNo: string | null;
  note: string | null;
};
type Row = {
  id: string;
  contractId: string;
  contractNumber: string;
  customer: string;
  amendmentNumber: string | null;
  month: string;
  periodFrom: string;
  periodTo: string;
  amount: number;
  received: number;
  outstanding: number;
  status: 'unpaid' | 'partial' | 'paid';
  statusLabel: string;
  note: string | null;
  receipts: Receipt[];
};
type Resp = { items: Row[]; totals: { amount: number; received: number; outstanding: number } };

const COLOR: Record<Row['status'], string> = { unpaid: 'gold', partial: 'blue', paid: 'green' };
const FILTERS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'unpaid', label: 'Chưa thu' },
  { value: 'partial', label: 'Thu một phần' },
  { value: 'paid', label: 'Đã thu đủ' },
];

/** Lịch phải thu theo tháng của hợp đồng (như app cũ) và phiếu thu tùy chọn. */
export default function ReceivablesPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const canWrite = can('contracts.write');
  const [month, setMonth] = useState<Dayjs | null>(dayjs());
  const [status, setStatus] = useState('all');
  const [contractId, setContractId] = useState<string | undefined>();
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<Row | null>(null);
  const [form] = Form.useForm();
  const [payForm] = Form.useForm();

  const qs = new URLSearchParams();
  if (month) qs.set('month', month.format('YYYY-MM'));
  if (status !== 'all') qs.set('status', status);
  if (contractId) qs.set('contractId', contractId);
  const list = useApi<Resp>(can('contracts.read') ? `/api/receivables?${qs}` : null);
  const contracts = useApi<{ items: ContractRow[] }>(
    can('contracts.read') ? '/api/contracts?pageSize=200' : null,
  );
  if (!can('contracts.read'))
    return <Alert type="warning" showIcon message="Bạn chưa có quyền xem phải thu." />;

  const contractOptions = (contracts.data?.items ?? []).map((c) => ({
    value: c.id,
    label: `${c.number} · ${c.customer.name}`,
  }));
  // Dòng đang mở ở cửa sổ phiếu thu lấy lại từ danh sách mới nhất để thấy số vừa ghi.
  const current = paying ? (list.data?.items.find((r) => r.id === paying.id) ?? paying) : null;

  async function add() {
    const v = await form.validateFields();
    const [from, to] = v.period as [Dayjs, Dayjs];
    const { error } = await postJson('/api/receivables', {
      contractId: v.contractId,
      periodFrom: from.format('YYYY-MM-DD'),
      periodTo: to.format('YYYY-MM-DD'),
      amount: v.amount,
      note: v.note || null,
    });
    if (error) return void message.error(error);
    message.success('Đã thêm khoản phải thu');
    setAdding(false);
    form.resetFields();
    list.reload();
  }
  async function addReceipt() {
    if (!current) return;
    const v = await payForm.validateFields();
    const { error } = await postJson(`/api/receivables/${current.id}/receipts`, {
      amount: v.amount,
      receivedOn: (v.receivedOn as Dayjs).format('YYYY-MM-DD'),
      voucherNo: v.voucherNo || null,
      note: v.note || null,
    });
    if (error) return void message.error(error);
    payForm.resetFields();
    list.reload();
  }
  async function delReceipt(r: Receipt) {
    if (!current) return;
    const err = await sendJson('DELETE', `/api/receivables/${current.id}/receipts/${r.id}`);
    if (err) return void message.error(err);
    list.reload();
  }
  async function remove(r: Row) {
    const err = await sendJson('DELETE', `/api/receivables/${r.id}`);
    if (err) return void message.error(err);
    list.reload();
  }

  const totals = list.data?.totals;
  return (
    <>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 16 }} wrap>
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Phải thu theo tháng
          </Typography.Title>
          <Typography.Text type="secondary">
            Lịch thanh toán theo hợp đồng. Phiếu thu là tùy chọn: ghi khi khách đã trả để biết còn nợ bao
            nhiêu.
          </Typography.Text>
        </div>
        {canWrite ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)}>
            Thêm khoản phải thu
          </Button>
        ) : null}
      </Space>
      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap size="middle">
          <DatePicker
            picker="month"
            format="MM/YYYY"
            value={month}
            onChange={setMonth}
            placeholder="Mọi tháng"
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Mọi hợp đồng"
            style={{ width: 320 }}
            options={contractOptions}
            value={contractId}
            onChange={setContractId}
          />
          <Segmented options={FILTERS} value={status} onChange={(v) => setStatus(String(v))} />
        </Space>
      </Card>
      {list.error ? <Alert type="error" showIcon message={list.error} style={{ marginBottom: 12 }} /> : null}
      <Card style={{ marginBottom: 16 }}>
        <Space size={48} wrap>
          <Statistic title="Phải thu" value={vnd(totals?.amount ?? 0)} />
          <Statistic title="Đã thu" value={vnd(totals?.received ?? 0)} />
          <Statistic title="Còn lại" value={vnd(totals?.outstanding ?? 0)} />
        </Space>
      </Card>
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<Row>
          rowKey="id"
          loading={list.loading}
          dataSource={list.data?.items ?? []}
          pagination={{ pageSize: 20, showSizeChanger: false }}
          scroll={{ x: 'max-content' }}
          columns={[
            { title: 'Hợp đồng', dataIndex: 'contractNumber' },
            { title: 'Khách hàng', dataIndex: 'customer' },
            {
              title: 'Kỳ',
              render: (_, r) => (
                <>
                  {fmtDate(r.periodFrom)} – {fmtDate(r.periodTo)}
                  {r.amendmentNumber ? <Tag style={{ marginLeft: 8 }}>PL {r.amendmentNumber}</Tag> : null}
                </>
              ),
            },
            { title: 'Phải thu', align: 'right', render: (_, r) => vnd(r.amount) },
            { title: 'Đã thu', align: 'right', render: (_, r) => vnd(r.received) },
            { title: 'Còn lại', align: 'right', render: (_, r) => vnd(r.outstanding) },
            { title: 'Trạng thái', render: (_, r) => <Tag color={COLOR[r.status]}>{r.statusLabel}</Tag> },
            {
              title: '',
              fixed: 'right',
              render: (_, r) => (
                <Space>
                  <Button type="link" onClick={() => setPaying(r)}>
                    Phiếu thu ({r.receipts.length})
                  </Button>
                  {canWrite && !r.receipts.length ? (
                    <Popconfirm title="Xóa khoản phải thu này?" onConfirm={() => void remove(r)}>
                      <Button type="link" danger>
                        Xóa
                      </Button>
                    </Popconfirm>
                  ) : null}
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        title="Thêm khoản phải thu"
        open={adding}
        okText="Lưu"
        cancelText="Hủy"
        onCancel={() => setAdding(false)}
        onOk={() => void add()}
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="contractId"
            label="Hợp đồng"
            rules={[{ required: true, message: 'Chọn hợp đồng' }]}
          >
            <Select showSearch optionFilterProp="label" options={contractOptions} />
          </Form.Item>
          <Form.Item name="period" label="Kỳ thanh toán" rules={[{ required: true, message: 'Chọn kỳ' }]}>
            <DatePicker.RangePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="amount"
            label="Số phải thu (đ)"
            rules={[{ required: true, message: 'Nhập số tiền' }]}
          >
            <InputNumber min={0} style={{ width: '100%' }} step={1000000} />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú">
            <Input maxLength={300} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={current ? `Phiếu thu · ${current.contractNumber} · ${fmtDate(current.periodFrom)}` : ''}
        open={!!current}
        footer={null}
        width={680}
        onCancel={() => setPaying(null)}
      >
        {current ? (
          <>
            <Typography.Paragraph>
              Phải thu {vnd(current.amount)}, đã thu {vnd(current.received)}, còn {vnd(current.outstanding)}.
            </Typography.Paragraph>
            <Table<Receipt>
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={current.receipts}
              locale={{ emptyText: 'Chưa có phiếu thu' }}
              columns={[
                { title: 'Ngày thu', render: (_, r) => fmtDate(r.receivedOn) },
                { title: 'Số tiền', align: 'right', render: (_, r) => vnd(r.amount) },
                { title: 'Số chứng từ', dataIndex: 'voucherNo' },
                { title: 'Ghi chú', dataIndex: 'note' },
                {
                  title: '',
                  render: (_, r) =>
                    canWrite ? (
                      <Popconfirm title="Xóa phiếu thu?" onConfirm={() => void delReceipt(r)}>
                        <Button type="link" danger>
                          Xóa
                        </Button>
                      </Popconfirm>
                    ) : null,
                },
              ]}
            />
            {canWrite ? (
              <Form
                form={payForm}
                layout="inline"
                style={{ marginTop: 16, rowGap: 8 }}
                initialValues={{ receivedOn: dayjs() }}
              >
                <Form.Item name="receivedOn" rules={[{ required: true, message: 'Chọn ngày' }]}>
                  <DatePicker format="DD/MM/YYYY" />
                </Form.Item>
                <Form.Item name="amount" rules={[{ required: true, message: 'Nhập số tiền' }]}>
                  <InputNumber min={1} placeholder="Số tiền" style={{ width: 150 }} />
                </Form.Item>
                <Form.Item name="voucherNo">
                  <Input placeholder="Số chứng từ" maxLength={64} style={{ width: 150 }} />
                </Form.Item>
                <Button type="primary" onClick={() => void addReceipt()}>
                  Ghi phiếu thu
                </Button>
              </Form>
            ) : null}
          </>
        ) : null}
      </Modal>
    </>
  );
}
