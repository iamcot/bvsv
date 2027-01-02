'use client';

import { PrinterOutlined, UploadOutlined } from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Popconfirm,
  Row,
  Space,
  Statistic,
  Steps,
  Table,
  Tag,
  Typography,
  Upload,
} from 'antd';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '../../../../../components/auth-provider';
import { apiFetch } from '../../../../../lib/auth';
import { vnd } from '../../../../../lib/contracts';
import { uploadDocument } from '../../../../../lib/upload';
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
  fullByContract?: boolean;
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
  detail: {
    lines: Line[];
    warnings: string[];
    roster?: { name: string; total: number; hours: Record<string, number> }[];
  };
};

const cell = { border: '1px solid #000', padding: '2px 3px', textAlign: 'center' as const };
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const weekdayLabel = (k: string) => WD[new Date(`${k}T00:00:00Z`).getUTCDay()];
const isWeekend = (k: string) => [0, 6].includes(new Date(`${k}T00:00:00Z`).getUTCDay());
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
    const key = 'upload-proof';
    const err = await uploadDocument(`/api/acceptances/${id}/proof?name=${encodeURIComponent(f.name)}`, f, (p) =>
      message.open({
        key,
        type: 'loading',
        duration: 0,
        content: p >= 1 ? `${f.name}: đã gửi xong, đang xử lý…` : `Đang tải ${f.name}: ${Math.round(p * 100)}%`,
      }),
    );
    message.destroy(key);
    if (err) return void message.error(`Không tải được "${f.name}": ${err}`);
    message.success('Đã tải bằng chứng');
    d.reload();
  }
  async function openProof() {
    const res = await apiFetch(`/api/acceptances/${id}/proof`);
    if (!res.ok) return void message.error(await readError(res));
    window.open(URL.createObjectURL(await res.blob()), '_blank');
  }

  if (d.error) return <Alert type="error" showIcon message={d.error} />;
  if (!r) return <Typography.Text>Đang tải…</Typography.Text>;
  const roster = r.detail.roster ?? [];
  const dim = new Date(Number(r.month.slice(0, 4)), Number(r.month.slice(5)), 0).getDate();
  const dayKeys = Array.from({ length: dim }, (_, i) => `${r.month}-${String(i + 1).padStart(2, '0')}`);
  const warnings = [
    ...r.detail.warnings,
    ...r.detail.lines.flatMap((l) => l.warnings.map((w) => `${l.positionName}: ${w}`)),
  ];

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
              <Button
                type="primary"
                loading={busy}
                disabled={r.unlockedDays > 0}
                onClick={() => void act('approve', 'Đã duyệt')}
              >
                Duyệt
              </Button>
            </>
          ) : null}
          {write && r.status === 'approved' ? (
            <>
              <Upload
                accept=".pdf,.jpg,.jpeg,.png"
                showUploadList={false}
                beforeUpload={(f) => {
                  void upload(f);
                  return false;
                }}
              >
                <Button icon={<UploadOutlined />}>Tải bản đã ký</Button>
              </Upload>
              <Button
                type="primary"
                loading={busy}
                disabled={!r.hasProof}
                onClick={() => void act('confirm', 'Đã xác nhận')}
              >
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
              <Popconfirm
                title="Mở lại biên bản về nháp? Bằng chứng sẽ bị xóa."
                onConfirm={() => void act('reopen', 'Đã mở lại')}
              >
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
        items={[
          { title: 'Nháp' },
          { title: 'Đã duyệt' },
          { title: 'Đã xác nhận (có bản ký)' },
          { title: 'Chuyển kế toán' },
        ]}
      />
      {warnings.map((w) => (
        <Alert key={w} type="warning" showIcon message={w} style={{ marginBottom: 8 }} />
      ))}
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}>
          <Card size="small">
            <Statistic title="Giờ phải cung cấp" value={r.requiredHours} formatter={(v) => num(Number(v))} />
          </Card>
        </Col>
        <Col xs={12} lg={6}>
          <Card size="small">
            <Statistic title="Giờ thực tế" value={r.actualHours} formatter={(v) => num(Number(v))} />
          </Card>
        </Col>
        <Col xs={12} lg={6}>
          <Card size="small">
            <Statistic title="Thành tiền (chưa VAT)" value={r.amount} formatter={(v) => vnd(Number(v))} />
          </Card>
        </Col>
        <Col xs={12} lg={6}>
          <Card size="small">
            <Statistic title={`Gồm VAT ${r.vatPercent}%`} value={r.total} formatter={(v) => vnd(Number(v))} />
          </Card>
        </Col>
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
            {
              title: 'Giờ thực tế',
              align: 'right',
              render: (_, l) =>
                l.fullByContract ? (
                  <span>
                    {num(l.actualHours)} <Tag color="blue">Tính đủ theo hợp đồng</Tag>
                  </span>
                ) : (
                  num(l.actualHours)
                ),
            },
            { title: 'Thành tiền', align: 'right', render: (_, l) => vnd(l.amount) },
          ]}
        />
        <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
          Thành tiền = số vị trí × đơn giá tháng × giờ thực tế ÷ giờ phải cung cấp cả tháng. Giờ thực tế là
          giờ vị trí có người từ công đã khóa, ca chồng nhau không tính đôi. Không trừ phạt ở biên bản.
        </Typography.Paragraph>
      </Card>

      {/* Bản in: theo biên bản mẫu của khách (hàng = nhân viên, cột = ngày, ô = giờ) */}
      <div
        id="acceptance-print"
        className="hidden print:block"
        style={{ padding: 8, color: '#000', fontSize: 12 }}
      >
        <style>{'@media print { @page { size: A4 landscape; margin: 10mm; } }'}</style>
        <p style={{ fontWeight: 700, margin: 0 }}>CÔNG TY CP DVBV SAO VÀNG FB</p>
        <h2 style={{ textAlign: 'center', fontSize: 18, fontWeight: 700, margin: '4px 0' }}>
          BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG HOÀN THÀNH THÁNG {monthLabel(r.month)}
        </h2>
        <p style={{ textAlign: 'center', margin: 0 }}>
          Từ ngày 01/{r.month.slice(5)}/{r.month.slice(0, 4)} đến ngày {dim}/{r.month.slice(5)}/
          {r.month.slice(0, 4)}
        </p>
        <p style={{ textAlign: 'center', margin: '2px 0 8px' }}>
          Mục tiêu: {r.customer} - {r.site} (HĐ {r.contractNumber})
        </p>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead>
            <tr>
              <th style={cell} rowSpan={2}>
                Stt
              </th>
              <th style={cell} rowSpan={2}>
                Họ và tên
              </th>
              {dayKeys.map((k, i) => (
                <th key={k} style={{ ...cell, background: isWeekend(k) ? '#d9d9d9' : undefined }}>
                  {String(i + 1).padStart(2, '0')}
                </th>
              ))}
              <th style={cell} rowSpan={2}>
                Tổng giờ
              </th>
            </tr>
            <tr>
              {dayKeys.map((k) => (
                <th key={k} style={{ ...cell, background: isWeekend(k) ? '#d9d9d9' : undefined }}>
                  {weekdayLabel(k)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {roster.map((e, i) => (
              <tr key={e.name + i}>
                <td style={cell}>{i + 1}</td>
                <td style={{ ...cell, textAlign: 'left', whiteSpace: 'nowrap' }}>{e.name}</td>
                {dayKeys.map((k) => (
                  <td key={k} style={{ ...cell, background: isWeekend(k) ? '#d9d9d9' : undefined }}>
                    {e.hours[k] ? num(e.hours[k]) : ''}
                  </td>
                ))}
                <td style={{ ...cell, fontWeight: 700 }}>{num(e.total)}</td>
              </tr>
            ))}
            <tr>
              <td style={{ ...cell, fontWeight: 700 }} colSpan={2}>
                Tổng
              </td>
              {dayKeys.map((k) => {
                const t = roster.reduce((x, e) => x + (e.hours[k] ?? 0), 0);
                return (
                  <td
                    key={k}
                    style={{ ...cell, fontWeight: 700, background: isWeekend(k) ? '#d9d9d9' : undefined }}
                  >
                    {t ? num(t) : ''}
                  </td>
                );
              })}
              <td style={{ ...cell, fontWeight: 700 }}>{num(roster.reduce((x, e) => x + e.total, 0))}</td>
            </tr>
          </tbody>
        </table>
        <p style={{ margin: '8px 0 4px' }}>
          Giờ phải cung cấp: <b>{num(r.requiredHours)}</b> · Giờ thực tế (vị trí có người, không cộng giờ
          chồng ca): <b>{num(r.actualHours)}</b> · Thành tiền chưa VAT: <b>{vnd(r.amount)}</b> · VAT{' '}
          {r.vatPercent}%: <b>{vnd(r.vatAmount)}</b> · Tổng thanh toán: <b>{vnd(r.total)}</b>
        </p>
        <Row style={{ marginTop: 16, textAlign: 'center' }}>
          <Col span={12}>
            <b>XÁC NHẬN {r.customer.toUpperCase()}</b>
            <br />
            {r.site}
          </Col>
          <Col span={12}>
            Hồ Chí Minh, ngày .... tháng .... năm {r.month.slice(0, 4)}
            <br />
            <b>CÔNG TY CP DVBV SAO VÀNG FB</b>
            <br />
            {r.unit}
          </Col>
        </Row>
      </div>
    </>
  );
}
