'use client';

import { useSearchParams } from 'next/navigation';
import { useBadgeTab, withCount } from '../../../components/badges';
import { PlusOutlined } from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Drawer,
  Input,
  Modal,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { InspectionDrawer } from '../../../components/kiem-tra/inspection-form';
import { openPhoto } from '../../../components/kiem-tra/photo-field';
import {
  GRADE_TAG,
  KIND_LABEL,
  SEVERITY_TAG,
  VIOLATION_STATUS_TAG,
  type InspectionDetail,
  type InspectionRow,
  type Violation,
} from '../../../lib/inspection';
import { fmtDate } from '../../../lib/report';
import { postJson, useApi } from '../../../lib/use-api';

/** Kiểm tra mục tiêu (D4): phiếu chấm điểm theo checklist và theo dõi khắc phục lỗi. */
export default function InspectionsPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const [create, setCreate] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const sp = useSearchParams();
  const qTab = sp.get('tab');
  const qVf = sp.get('vf');
  const [tab, setTab] = useState(qTab === 'violations' || qTab === 'stale' ? qTab : 'forms');
  const [status, setStatus] = useState<string>(qVf ? `status=${qVf}` : '');
  useEffect(() => {
    if (qTab === 'violations' || qTab === 'stale') setTab(qTab);
    if (qVf) setStatus(`status=${qVf}`);
  }, [qTab, qVf]);
  const nOpen = useBadgeTab('open');
  const nOverdue = useBadgeTab('overdue');
  const nFixed = useBadgeTab('fixed');
  const nStale = useBadgeTab('stale');
  const stale = useApi<{
    items: { id: string; code: string; name: string; lastInspectDate: string | null }[];
  }>(can('reports.read') ? '/api/inspections/stale-sites' : null);
  const [fixing, setFixing] = useState<Violation | null>(null);
  const [fixNote, setFixNote] = useState('');
  const list = useApi<{ items: InspectionRow[] }>(
    can('reports.read') ? '/api/inspections?pageSize=100' : null,
  );
  const vio = useApi<{ items: Violation[] }>(
    can('reports.read') ? `/api/inspections/violations?pageSize=100${status ? `&${status}` : ''}` : null,
  );
  const detail = useApi<InspectionDetail>(detailId ? `/api/inspections/${detailId}` : null);

  if (!can('reports.read'))
    return <Alert type="warning" showIcon message="Bạn chưa có quyền xem kiểm tra mục tiêu." />;
  const canWrite = can('roster.write');
  const reload = () => {
    list.reload();
    vio.reload();
  };
  const act = async (path: string, body: unknown = {}) => {
    const { error } = await postJson(path, body);
    if (error) message.error(error);
    else {
      message.success('Đã cập nhật');
      reload();
    }
  };
  const photo = (k: string | null) =>
    k ? (
      <Button type="link" size="small" onClick={() => void openPhoto(k)}>
        Xem ảnh
      </Button>
    ) : null;

  return (
    <>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 16 }} wrap>
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Kiểm tra mục tiêu
          </Typography.Title>
          <Typography.Text type="secondary">
            Phiếu kiểm tra đột xuất/định kỳ chấm điểm thang 100, kèm ảnh và lỗi cần khắc phục.
          </Typography.Text>
        </div>
        {canWrite ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreate(true)}>
            Lập phiếu kiểm tra
          </Button>
        ) : null}
      </Space>
      <Tabs
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'forms',
            label: 'Phiếu kiểm tra',
            children: (
              <Card styles={{ body: { padding: 0 } }}>
                <Table<InspectionRow>
                  rowKey="id"
                  loading={list.loading}
                  dataSource={list.data?.items ?? []}
                  pagination={{ pageSize: 20, showSizeChanger: false }}
                  onRow={(r) => ({ onClick: () => setDetailId(r.id), style: { cursor: 'pointer' } })}
                  columns={[
                    { title: 'Ngày', dataIndex: 'inspectDate', render: (d: string) => fmtDate(d) },
                    { title: 'Mục tiêu', dataIndex: 'siteName' },
                    {
                      title: 'Hình thức',
                      dataIndex: 'kind',
                      render: (k: InspectionRow['kind']) => KIND_LABEL[k],
                    },
                    { title: 'Người kiểm tra', dataIndex: 'inspectorName' },
                    {
                      title: 'Điểm',
                      dataIndex: 'score',
                      render: (s: number, r) => (
                        <Tag color={GRADE_TAG[r.grade].color}>
                          {s} · {GRADE_TAG[r.grade].label}
                        </Tag>
                      ),
                    },
                    {
                      title: 'Lỗi',
                      render: (_: unknown, r) =>
                        r.violationCount ? `${r.violationCount} (còn ${r.openViolations})` : '–',
                    },
                  ]}
                />
              </Card>
            ),
          },
          {
            key: 'stale',
            label: withCount('Chưa kiểm tra quá 30 ngày', nStale),
            children: (
              <Card styles={{ body: { padding: 0 } }}>
                <Table
                  rowKey="id"
                  loading={stale.loading}
                  dataSource={stale.data?.items ?? []}
                  pagination={{ pageSize: 20, showSizeChanger: false }}
                  columns={[
                    { title: 'Mục tiêu', dataIndex: 'name' },
                    { title: 'Mã', dataIndex: 'code' },
                    {
                      title: 'Lần kiểm tra gần nhất',
                      dataIndex: 'lastInspectDate',
                      render: (d: string | null) => (d ? fmtDate(d) : 'Chưa từng kiểm tra'),
                    },
                  ]}
                />
              </Card>
            ),
          },
          {
            key: 'violations',
            label: withCount('Lỗi cần khắc phục', (nOpen ?? 0) + (nFixed ?? 0) || undefined),
            children: (
              <>
                <Space style={{ marginBottom: 12 }} wrap>
                  {(
                    [
                      ['', 'Tất cả'],
                      ['status=open', withCount('Chưa khắc phục', nOpen)],
                      ['overdue=true', withCount('Quá hạn', nOverdue)],
                      ['status=fixed', withCount('Chờ xác nhận', nFixed)],
                      ['status=verified', 'Đã xác nhận'],
                    ] as const
                  ).map(([k, l]) => (
                    <Button key={k} type={status === k ? 'primary' : 'default'} onClick={() => setStatus(k)}>
                      {l}
                    </Button>
                  ))}
                </Space>
                <Card styles={{ body: { padding: 0 } }}>
                  <Table<Violation>
                    rowKey="id"
                    loading={vio.loading}
                    dataSource={vio.data?.items ?? []}
                    pagination={{ pageSize: 20, showSizeChanger: false }}
                    columns={[
                      { title: 'Mục tiêu', dataIndex: 'siteName' },
                      { title: 'Lỗi', dataIndex: 'description' },
                      {
                        title: 'Mức độ',
                        dataIndex: 'severity',
                        render: (s: Violation['severity']) => (
                          <Tag color={SEVERITY_TAG[s].color}>{SEVERITY_TAG[s].label}</Tag>
                        ),
                      },
                      {
                        title: 'Hạn',
                        dataIndex: 'dueDate',
                        render: (d: string | null, r) =>
                          d ? (
                            <span style={r.overdue ? { color: '#cf1322' } : undefined}>{fmtDate(d)}</span>
                          ) : (
                            '–'
                          ),
                      },
                      {
                        title: 'Trạng thái',
                        dataIndex: 'status',
                        render: (s: Violation['status']) => (
                          <Tag color={VIOLATION_STATUS_TAG[s].color}>{VIOLATION_STATUS_TAG[s].label}</Tag>
                        ),
                      },
                      { title: 'Ảnh', dataIndex: 'photoKey', render: (k: string | null) => photo(k) },
                      {
                        title: '',
                        fixed: 'right',
                        render: (_: unknown, r) =>
                          !canWrite ? null : r.status === 'open' ? (
                            <Button size="small" onClick={() => (setFixing(r), setFixNote(''))}>
                              Báo đã khắc phục
                            </Button>
                          ) : r.status === 'fixed' ? (
                            <Button
                              size="small"
                              type="primary"
                              onClick={() => void act(`/api/inspections/violations/${r.id}/verify`)}
                            >
                              Xác nhận
                            </Button>
                          ) : null,
                      },
                    ]}
                  />
                </Card>
              </>
            ),
          },
        ]}
      />
      <InspectionDrawer open={create} onClose={() => setCreate(false)} onSaved={reload} />
      <Modal
        title="Báo đã khắc phục"
        open={!!fixing}
        okText="Gửi"
        cancelText="Hủy"
        okButtonProps={{ disabled: !fixNote.trim() }}
        onCancel={() => setFixing(null)}
        onOk={async () => {
          if (fixing) await act(`/api/inspections/violations/${fixing.id}/fix`, { note: fixNote.trim() });
          setFixing(null);
        }}
      >
        <Typography.Paragraph>{fixing?.description}</Typography.Paragraph>
        <Input.TextArea
          rows={3}
          maxLength={1000}
          placeholder="Đã làm gì để khắc phục"
          value={fixNote}
          onChange={(e) => setFixNote(e.target.value)}
        />
      </Modal>
      <Drawer
        title="Phiếu kiểm tra"
        open={!!detailId}
        onClose={() => setDetailId(null)}
        size="large"
        destroyOnHidden
      >
        {detail.data ? (
          <>
            <Descriptions size="small" column={2} style={{ marginBottom: 16 }}>
              <Descriptions.Item label="Mục tiêu">{detail.data.siteName}</Descriptions.Item>
              <Descriptions.Item label="Ngày">{fmtDate(detail.data.inspectDate)}</Descriptions.Item>
              <Descriptions.Item label="Người kiểm tra">{detail.data.inspectorName}</Descriptions.Item>
              <Descriptions.Item label="Điểm">
                <Tag color={GRADE_TAG[detail.data.grade].color}>
                  {detail.data.score} · {GRADE_TAG[detail.data.grade].label}
                </Tag>
              </Descriptions.Item>
              {detail.data.note ? (
                <Descriptions.Item label="Nhận xét" span={2}>
                  {detail.data.note}
                </Descriptions.Item>
              ) : null}
            </Descriptions>
            <Table
              size="small"
              rowKey="criterionKey"
              pagination={false}
              dataSource={detail.data.items}
              columns={[
                { title: 'Tiêu chí', dataIndex: 'label' },
                { title: 'Điểm', dataIndex: 'weight', width: 60 },
                {
                  title: 'Kết quả',
                  dataIndex: 'passed',
                  width: 110,
                  render: (p: boolean | null) =>
                    p === null ? (
                      <Tag>Không áp dụng</Tag>
                    ) : p ? (
                      <Tag color="green">Đạt</Tag>
                    ) : (
                      <Tag color="red">Không đạt</Tag>
                    ),
                },
                {
                  title: 'Ghi chú',
                  render: (_: unknown, i) => (
                    <>
                      {i.note} {photo(i.photoKey)}
                    </>
                  ),
                },
              ]}
            />
            {detail.data.violations.length ? (
              <Typography.Title level={5} style={{ marginTop: 16 }}>
                Lỗi cần khắc phục
              </Typography.Title>
            ) : null}
            {detail.data.violations.map((v) => (
              <div key={v.id} style={{ marginBottom: 8 }}>
                <Tag color={SEVERITY_TAG[v.severity].color}>{SEVERITY_TAG[v.severity].label}</Tag>
                {v.description}{' '}
                <Tag color={VIOLATION_STATUS_TAG[v.status].color}>{VIOLATION_STATUS_TAG[v.status].label}</Tag>
                {photo(v.photoKey)}
                {v.fixNote ? <Typography.Text type="secondary"> · {v.fixNote}</Typography.Text> : null}
              </div>
            ))}
          </>
        ) : null}
      </Drawer>
    </>
  );
}
