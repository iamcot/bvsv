'use client';

import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Form,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useMemo, useState } from 'react';
import { useAuth } from '../auth-provider';
import { SiteStandardsDialog } from '../catalog/site-standards-dialog';
import { useWorkUnit } from '../work-unit';
import { sendJson, useApi } from '../../lib/use-api';

type Std = {
  minAge: number | null;
  maxAge: number | null;
  minHeightCm: number | null;
  minExperienceMonths: number | null;
  requiredCertTypeIds: string[];
  note: string | null;
  enforcement: 'block' | 'warn';
  configured: boolean;
};
type Row = {
  siteId: string;
  siteCode: string;
  siteName: string;
  customerId: string;
  customerName: string;
  unitName: string;
  standard: Std;
  chips: string[];
  guards: number;
  unmetCount: number;
};
type Overview = { day: string; items: Row[]; totalUnmet: number };
type Unmet = {
  day: string;
  enforcement: 'block' | 'warn' | null;
  items: {
    employeeId: string;
    code: string;
    fullName: string;
    unitName: string;
    unmet: { code: string; label: string; detail: string }[];
  }[];
};
type CertType = { id: string; name: string };

/** Tiêu chuẩn nhân viên bảo vệ theo mục tiêu (D9): tổng hợp trên dữ liệu D2, số người đang xếp chưa đạt và lý do. */
export function StandardsPage() {
  const { can } = useAuth();
  const { scoped } = useWorkUnit();
  const canWrite = can('sites.write');
  const [customerId, setCustomerId] = useState<string | undefined>();
  const [onlyUnmet, setOnlyUnmet] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [edit, setEdit] = useState<Row | null>(null);
  const [unmetOf, setUnmetOf] = useState<Row | null>(null);
  const [defOpen, setDefOpen] = useState(false);
  const qs = new URLSearchParams();
  if (customerId) qs.set('customerId', customerId);
  if (onlyUnmet) qs.set('onlyUnmet', '1');
  if (configured) qs.set('configured', '1');
  const list = useApi<Overview>(scoped(`/api/sites/standards/overview?${qs}`));
  const all = useApi<Overview>(scoped('/api/sites/standards/overview'));
  const def = useApi<Std>('/api/sites/standards/default');
  const types = useApi<CertType[]>('/api/certificate-types');
  const typeName = useMemo(() => new Map((types.data ?? []).map((t) => [t.id, t.name])), [types.data]);
  const customers = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of all.data?.items ?? []) m.set(r.customerId, r.customerName);
    return [...m].map(([value, label]) => ({ value, label }));
  }, [all.data]);
  if (!can('sites.read')) return <Alert type="warning" showIcon message="Bạn chưa có quyền xem mục này." />;

  const d = def.data;
  const defChips = d
    ? [
        d.minAge != null || d.maxAge != null ? `Tuổi ${d.minAge ?? '…'}–${d.maxAge ?? '…'}` : null,
        d.minHeightCm != null ? `Cao ≥ ${d.minHeightCm} cm` : null,
        d.minExperienceMonths != null ? `Kinh nghiệm ≥ ${d.minExperienceMonths} tháng` : null,
        ...d.requiredCertTypeIds.map((i) => typeName.get(i) ?? 'Chứng chỉ'),
      ].filter(Boolean)
    : [];

  return (
    <>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Tiêu chuẩn nhân viên bảo vệ
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        Tiêu chuẩn khách hàng yêu cầu tại từng mục tiêu (tuổi, chiều cao, kinh nghiệm, chứng chỉ còn hạn) và
        số nhân viên đang làm tại mục tiêu chưa đạt. Điều động nhân viên chưa đạt sẽ bị cảnh báo hoặc chặn
        theo chế độ của mục tiêu.
      </Typography.Paragraph>
      <Card size="small" style={{ marginBottom: 12 }}>
        <Space wrap>
          <b>Tiêu chuẩn mặc định toàn công ty:</b>
          {d?.configured ? (
            defChips.map((c) => <Tag key={String(c)}>{c}</Tag>)
          ) : (
            <span style={{ color: '#888' }}>chưa đặt</span>
          )}
          {canWrite ? (
            <Button size="small" onClick={() => setDefOpen(true)}>
              {d?.configured ? 'Sửa' : 'Đặt'}
            </Button>
          ) : null}
        </Space>
        <div style={{ color: '#888', fontSize: 12, marginTop: 4 }}>
          Chỉ là giá trị gợi ý khi lập tiêu chuẩn cho mục tiêu chưa có; không tự áp dụng cho mục tiêu nào.
        </div>
      </Card>
      <Space wrap style={{ marginBottom: 12 }}>
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="Khách hàng"
          style={{ width: 240 }}
          value={customerId}
          onChange={setCustomerId}
          options={customers}
        />
        <Checkbox checked={configured} onChange={(e) => setConfigured(e.target.checked)}>
          Chỉ mục tiêu đã đặt tiêu chuẩn
        </Checkbox>
        <Checkbox checked={onlyUnmet} onChange={(e) => setOnlyUnmet(e.target.checked)}>
          Chỉ mục tiêu có người chưa đạt
          {all.data ? ` (${all.data.items.filter((i) => i.unmetCount > 0).length})` : ''}
        </Checkbox>
      </Space>
      {list.error ? <Alert type="error" showIcon message={list.error} style={{ marginBottom: 12 }} /> : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<Row>
          rowKey="siteId"
          size="middle"
          loading={list.loading}
          dataSource={list.data?.items ?? []}
          scroll={{ x: 'max-content' }}
          pagination={{ pageSize: 50, showSizeChanger: false, hideOnSinglePage: true }}
          columns={[
            {
              title: 'Mục tiêu',
              render: (_, r) => (
                <>
                  <b>{r.siteName}</b>
                  <div style={{ color: '#888', fontSize: 12 }}>
                    {r.siteCode} · {r.unitName}
                  </div>
                </>
              ),
            },
            { title: 'Khách hàng', dataIndex: 'customerName' },
            {
              title: 'Tiêu chuẩn đang áp dụng',
              render: (_, r) =>
                r.chips.length ? (
                  <Space size={[4, 4]} wrap>
                    {r.chips.map((c) => (
                      <Tag key={c}>{c}</Tag>
                    ))}
                  </Space>
                ) : (
                  <span style={{ color: '#888' }}>Chưa đặt</span>
                ),
            },
            {
              title: 'Khi không đạt',
              render: (_, r) =>
                !r.standard.configured ? (
                  '–'
                ) : r.standard.enforcement === 'block' ? (
                  <Tag color="red">Chặn</Tag>
                ) : (
                  <Tag color="gold">Cảnh báo</Tag>
                ),
            },
            { title: 'Đang làm', dataIndex: 'guards', align: 'right' },
            {
              title: 'Chưa đạt',
              align: 'right',
              render: (_, r) =>
                r.unmetCount > 0 ? (
                  <Button size="small" danger onClick={() => setUnmetOf(r)}>
                    {r.unmetCount} người
                  </Button>
                ) : (
                  <span style={{ color: '#888' }}>{r.standard.configured ? '0' : '–'}</span>
                ),
            },
            {
              title: '',
              fixed: 'right' as const,
              render: (_, r) => (
                <Button size="small" onClick={() => setEdit(r)}>
                  {canWrite ? 'Sửa tiêu chuẩn' : 'Xem'}
                </Button>
              ),
            },
          ]}
        />
      </Card>
      {edit ? (
        <SiteStandardsDialog
          siteId={edit.siteId}
          siteName={edit.siteName}
          canWrite={canWrite}
          onClose={() => {
            setEdit(null);
            list.reload();
            all.reload();
          }}
        />
      ) : null}
      <UnmetModal row={unmetOf} onClose={() => setUnmetOf(null)} />
      <DefaultModal
        open={defOpen}
        value={d}
        types={types.data ?? []}
        onClose={(saved) => {
          setDefOpen(false);
          if (saved) def.reload();
        }}
      />
    </>
  );
}

function UnmetModal({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const data = useApi<Unmet>(row ? `/api/sites/${row.siteId}/standards/unmet` : null);
  return (
    <Modal
      open={row !== null}
      onCancel={onClose}
      footer={null}
      width={760}
      title={row ? `Chưa đạt tiêu chuẩn: ${row.siteName}` : ''}
      destroyOnHidden
    >
      {data.error ? <Alert type="error" showIcon message={data.error} /> : null}
      <Table
        rowKey="employeeId"
        size="small"
        loading={data.loading}
        pagination={false}
        dataSource={data.data?.items ?? []}
        columns={[
          { title: 'Nhân viên', render: (_, r) => <b>{r.fullName}</b> },
          { title: 'Mã', dataIndex: 'code' },
          { title: 'Đơn vị', dataIndex: 'unitName' },
          {
            title: 'Lý do',
            render: (_, r) => (
              <Space direction="vertical" size={2}>
                {r.unmet.map((u) => (
                  <span key={u.code}>
                    <Tag color="red">{u.label}</Tag>
                    {u.detail}
                  </span>
                ))}
              </Space>
            ),
          },
        ]}
      />
    </Modal>
  );
}

function DefaultModal({
  open,
  value,
  types,
  onClose,
}: {
  open: boolean;
  value: Std | null;
  types: CertType[];
  onClose: (saved: boolean) => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  async function save() {
    const v = await form.validateFields();
    setBusy(true);
    const err = await sendJson('PUT', '/api/sites/standards/default', {
      minAge: v.minAge ?? null,
      maxAge: v.maxAge ?? null,
      minHeightCm: v.minHeightCm ?? null,
      minExperienceMonths: v.minExperienceMonths ?? null,
      requiredCertTypeIds: v.requiredCertTypeIds ?? [],
      enforcement: v.enforcement ?? 'warn',
    });
    setBusy(false);
    if (err) return void message.error(err);
    message.success('Đã lưu tiêu chuẩn mặc định');
    onClose(true);
  }
  return (
    <Modal
      open={open}
      title="Tiêu chuẩn mặc định toàn công ty"
      okText="Lưu"
      cancelText="Hủy"
      confirmLoading={busy}
      onOk={() => void save()}
      onCancel={() => onClose(false)}
      destroyOnHidden
      afterOpenChange={(o) => {
        if (o) form.setFieldsValue(value ?? {});
      }}
    >
      <Form form={form} layout="vertical" initialValues={value ?? { enforcement: 'warn' }}>
        <Space>
          <Form.Item name="minAge" label="Tuổi tối thiểu">
            <InputNumber min={16} max={80} />
          </Form.Item>
          <Form.Item name="maxAge" label="Tuổi tối đa">
            <InputNumber min={16} max={80} />
          </Form.Item>
        </Space>
        <Space>
          <Form.Item name="minHeightCm" label="Chiều cao tối thiểu (cm)">
            <InputNumber min={100} max={250} />
          </Form.Item>
          <Form.Item name="minExperienceMonths" label="Kinh nghiệm tối thiểu (tháng)">
            <InputNumber min={0} max={600} />
          </Form.Item>
        </Space>
        <Form.Item name="requiredCertTypeIds" label="Chứng chỉ bắt buộc (còn hạn)">
          <Select mode="multiple" options={types.map((t) => ({ value: t.id, label: t.name }))} />
        </Form.Item>
        <Form.Item name="enforcement" label="Khi không đạt">
          <Select
            options={[
              { value: 'warn', label: 'Cảnh báo' },
              { value: 'block', label: 'Chặn, cần duyệt ngoại lệ' },
            ]}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
