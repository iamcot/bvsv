'use client';

import { PrinterOutlined, UploadOutlined } from '@ant-design/icons';
import { Alert, App, Button, Card, Col, Descriptions, Popconfirm, Row, Space, Statistic, Steps, Table, Tag, Typography, Upload } from 'antd';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '../../../../../components/auth-provider';
import { apiFetch } from '../../../../../lib/auth';
import { vnd } from '../../../../../lib/contracts';
import { readError, sendJson, useApi } from '../../../../../lib/use-api';

type Line = {
  lineId: string;
  positionName: string;
  postName: string | null;
  shiftName: string | null;
  serviceName: string;
  quantity: number;
  unitPrice: number;
  hoursPerDay: number;
  requiredFullMonth: number;
  requiredActive: number;
  actualHours: number;
  amount: number;
  warnings: string[];
};
type Detail = {
  id: string;
  contractId: string;
  siteId: string;
  month: string;
  status: 'draft' | 'approved' | 'confirmed' | 'sent';
  statusLabel: string;
  contractNumber: string;
  customer: string;
  site: string;
  unit: string;
  requiredHours: number;
  actualHours: number;
  amount: number;
  vatPercent: number;
  vatAmount: number;
  total: number;
  unlockedDays: number;
  hasProof: boolean;
  proofName: string | null;
  detail: { lines: Line[]; warnings: string[] };
};

const STEP = { draft: 0, approved: 1, confirmed: 2, sent: 3 } as const;
const num = (n: number) => n.toLocaleString('vi-VN');
const monthLabel = (m: string) => `${m.slice(5)}/${m.slice(0, 4)}`;

export default function AcceptanceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const { message } = App.useApp();
  const d = useApi<Detail>(`/api/acceptances/${id}`);
  const [busy, setBusy] = useState(false);
  const r = d.data;
  const write = can('contracts.write');

  async function act(path: string, ok: string) {
    setBusy(true);
    const err = await sendJson('POST', `/api/acceptances/${id}/${path}`, {});
    setBusy(false);
    if (err) return void message.error(err);
    message.success(ok);
    d.reload();
  }
  async function recompute() {
    if (!r) return;
    setBusy(true);
    const res = await apiFetch('/api/acceptances', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractId: r.contractId, siteId: r.siteId, month: r.month }),
    });
    setBusy(false);
    if (!res.ok) return void message.error(await readError(res));
    message.success('Đã tính lại');
    d.reload();
  }
  async function upload(f: File) {
    const res = await apiFetch(`/api/acceptances/${id}/proof?name=${encodeURIComponent(f.name)}`, {
      method: 'POST',
      headers: { 'content-type': f.type || 'application/pdf' },
      body: f,
    });
    if (!res.ok) message.error(await readError(res));
    else {
      message.success('Đã tải bằng chứng');
      d.reload();
    }
  }
  async function openProof() {
    const res = await apiFetch(`/api/acceptances/${id}/proof`);
    if (!res.ok) return void message.error(await readError(res));
    window.open(URL.createObjectURL(await res.blob()), '_blank');
  }

  if (d.error) return <Alert type="error" showIcon message={d.error} />;
  if (!r) return <Typography.Text>Đang tải…</Typography.Text>;
  const warnings = [...r.detail.warnings, ...r.detail.lines.flatMap((l) => l.warnings.map((w) => `${l.positionName}: ${w}`))];

  return (
    <>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 16 }} wrap>
        <Typography.Title level={3} style={{ margin: 0 }}>
          Nghiệm thu {r.contractNumber} · {r.site} · tháng {monthLabel(r.month)} <Tag>{r.statusLabel}</Tag>
        </Typography.Title>
        <Space wrap>
          <Button icon={<PrinterOutlined />} onClick={() => window.print()}>
            In biên bản
          </Button>
          {write && r.status === 'draft' ? (
            <>
              <Button loading={busy} onClick={() => void recompute()}>
                Tính lại
              </Button>
              <Button type="primary" loading={busy} disabled={r.unlockedDays > 0} onClick={() => void act('approve', 'Đã duyệt')}>
                Duyệt
              </Button>
            </>
          ) : null}
          {write && r.status === 'approved' ? (
            <>
              <Upload accept=".pdf,.jpg,.jpeg,.png" showUploadList={false} beforeUpload={(f) => { void upload(f); return false; }}>
                <Button icon={<UploadOutlined />}>Tải bản đã ký</Button>
              </Upload>
              <Button type="primary" loading={busy} disabled={!r.hasProof} onClick={() => void act('confirm', 'Đã xác nhận')}>
                Đã xác nhận
              </Button>
              <Popconfirm title="Mở lại biên bản về nháp?" onConfirm={() => void act('reopen', 'Đã mở lại')}>
                <Button>Mở lại</Button>
              </Popconfirm>
            </>
          ) : null}
          {write && r.status === 'confirmed' ? (
            <>
              <Button type="primary" loading={busy} onClick={() => void act('send', 'Đã chuyển kế toán')}>
                Chuyển kế toán
              </Button>
              <Popconfirm title="Mở lại biên bản về nháp? Bằng chứng sẽ bị xóa." onConfirm={() => void act('reopen', 'Đã mở lại')}>
                <Button>Mở lại</Button>
              </Popconfirm>
            </>
          ) : null}
          {r.hasProof ? <Button onClick={() => void openProof()}>Xem bản đã ký</Button> : null}
        </Space>
      </Space>
      <Steps
        size="small"
        current={STEP[r.status]}
        style={{ marginBottom: 16 }}
        items={[{ title: 'Nháp' }, { title: 'Đã duyệt' }, { title: 'Đã xác nhận (có bản ký)' }, { title: 'Chuyển kế toán' }]}
      />
      {warnings.map((w) => (
        <Alert key={w} type="warning" showIcon message={w} style={{ marginBottom: 8 }} />
      ))}
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Giờ phải cung cấp" value={r.requiredHours} formatter={(v) => num(Number(v))} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Giờ thực tế" value={r.actualHours} formatter={(v) => num(Number(v))} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Thành tiền (chưa VAT)" value={r.amount} formatter={(v) => vnd(Number(v))} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title={`Gồm VAT ${r.vatPercent}%`} value={r.total} formatter={(v) => vnd(Number(v))} /></Card></Col>
      </Row>
      <Card title="Chi tiết theo vị trí">
        <Table<Line>
          rowKey="lineId"
          size="middle"
          pagination={false}
          dataSource={r.detail.lines}
          scroll={{ x: 'max-content' }}
          columns={[
            { title: 'Vị trí', render: (_, l) => l.postName ?? l.positionName },
            { title: 'Dịch vụ', render: (_, l) => `${l.serviceName} (${l.hoursPerDay}h)` },
            { title: 'SL', dataIndex: 'quantity', align: 'right' },
            { title: 'Đơn giá/tháng', align: 'right', render: (_, l) => vnd(l.unitPrice) },
            { title: 'Giờ phải có', align: 'right', render: (_, l) => num(l.requiredActive) },
            { title: 'Giờ thực tế', align: 'right', render: (_, l) => num(l.actualHours) },
            { title: 'Thành tiền', align: 'right', render: (_, l) => vnd(l.amount) },
          ]}
        />
        <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
          Thành tiền = số vị trí × đơn giá tháng × giờ thực tế ÷ giờ phải cung cấp cả tháng. Giờ thực tế là giờ vị trí có người từ công đã khóa, ca chồng nhau không tính đôi. Không trừ phạt ở biên bản.
        </Typography.Paragraph>
      </Card>

      {/* Bản in */}
      <div id="acceptance-print" className="hidden print:block" style={{ padding: 24, color: '#000', fontSize: 13 }}>
        <p style={{ textAlign: 'center', fontWeight: 700 }}>CÔNG TY CỔ PHẦN DỊCH VỤ BẢO VỆ SAO VÀNG FB</p>
        <h2 style={{ textAlign: 'center', fontSize: 18, fontWeight: 700, margin: '12px 0' }}>BIÊN BẢN NGHIỆM THU DỊCH VỤ BẢO VỆ</h2>
        <p style={{ textAlign: 'center' }}>Tháng {monthLabel(r.month)}</p>
        <Descriptions column={1} size="small" bordered style={{ margin: '12px 0' }}>
          <Descriptions.Item label="Hợp đồng số">{r.contractNumber}</Descriptions.Item>
          <Descriptions.Item label="Khách hàng">{r.customer}</Descriptions.Item>
          <Descriptions.Item label="Mục tiêu">{r.site}</Descriptions.Item>
          <Descriptions.Item label="Chi nhánh thực hiện">{r.unit}</Descriptions.Item>
        </Descriptions>
        <Table<Line>
          rowKey="lineId"
          size="small"
          pagination={false}
          bordered
          dataSource={r.detail.lines}
          columns={[
            { title: 'Vị trí', render: (_, l) => l.postName ?? l.positionName },
            { title: 'Số lượng', dataIndex: 'quantity', align: 'right' },
            { title: 'Giờ phải cung cấp', align: 'right', render: (_, l) => num(l.requiredActive) },
            { title: 'Giờ thực tế', align: 'right', render: (_, l) => num(l.actualHours) },
            { title: 'Đơn giá/tháng', align: 'right', render: (_, l) => vnd(l.unitPrice) },
            { title: 'Thành tiền', align: 'right', render: (_, l) => vnd(l.amount) },
          ]}
          summary={() => (
            <Table.Summary>
              <Table.Summary.Row>
                <Table.Summary.Cell index={0} colSpan={2}><b>Tổng cộng</b></Table.Summary.Cell>
                <Table.Summary.Cell index={2} align="right"><b>{num(r.requiredHours)}</b></Table.Summary.Cell>
                <Table.Summary.Cell index={3} align="right"><b>{num(r.actualHours)}</b></Table.Summary.Cell>
                <Table.Summary.Cell index={4} />
                <Table.Summary.Cell index={5} align="right"><b>{vnd(r.amount)}</b></Table.Summary.Cell>
              </Table.Summary.Row>
              <Table.Summary.Row>
                <Table.Summary.Cell index={0} colSpan={5}>Thuế GTGT {r.vatPercent}%</Table.Summary.Cell>
                <Table.Summary.Cell index={5} align="right">{vnd(r.vatAmount)}</Table.Summary.Cell>
              </Table.Summary.Row>
              <Table.Summary.Row>
                <Table.Summary.Cell index={0} colSpan={5}><b>Tổng thanh toán</b></Table.Summary.Cell>
                <Table.Summary.Cell index={5} align="right"><b>{vnd(r.total)}</b></Table.Summary.Cell>
              </Table.Summary.Row>
            </Table.Summary>
          )}
        />
        <Row style={{ marginTop: 48, textAlign: 'center' }}>
          <Col span={12}><b>ĐẠI DIỆN BÊN SỬ DỤNG DỊCH VỤ</b><br />(Ký, ghi rõ họ tên)</Col>
          <Col span={12}><b>ĐẠI DIỆN CÔNG TY SAO VÀNG</b><br />(Ký, ghi rõ họ tên)</Col>
        </Row>
      </div>
    </>
  );
}
