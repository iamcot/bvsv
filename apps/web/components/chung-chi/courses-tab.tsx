'use client';

import { FormDrawer } from '../detail-drawer';
import { PlusOutlined } from '@ant-design/icons';
import {
  App,
  Button,
  Card,
  Drawer,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
} from 'antd';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useBadgeTab, withCount } from '../badges';
import { DateInput } from '../antd-inputs';
import { useAuth } from '../auth-provider';
import { postJson, sendJson, useApi } from '../../lib/use-api';
import { EmployeeSelect } from './employee-select';
import {
  COURSE_STATUS,
  fmt,
  RESULT_LABEL,
  type Attendee,
  type CertType,
  type Course,
  type CourseDetail,
  type Page,
} from './types';

/** Kế hoạch đào tạo / huấn luyện (PCCC, CNCH, sơ cấp cứu, nghiệp vụ) và kết quả từng người dự. */
export function CoursesTab({
  types: allTypes,
  category,
}: {
  types: CertType[];
  /** Chỉ hiện khóa và loại chứng chỉ thuộc nhóm này (D10: `fire` = PCCC/CNCH). */
  category?: CertType['category'];
}) {
  const types = category ? allTypes.filter((t) => t.category === category) : allTypes;
  const { can } = useAuth();
  const { message } = App.useApp();
  const canWrite = can('people.write');
  const [status, setStatus] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const qFilter = useSearchParams().get('filter');
  const [noAtt, setNoAtt] = useState(qFilter === 'noAttendee');
  useEffect(() => {
    if (qFilter) setNoAtt(qFilter === 'noAttendee');
  }, [qFilter]);
  const nNoAtt = useBadgeTab('noAttendee');
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [form] = Form.useForm();
  const list = useApi<Page<Course>>(
    `/api/training-courses?page=${page}&pageSize=50${status ? `&status=${status}` : ''}${category ? `&category=${category}` : ''}`,
  );

  async function create() {
    const v = await form.validateFields();
    const { error } = await postJson('/api/training-courses', {
      title: v.title.trim(),
      typeId: v.typeId ?? null,
      startsOn: v.startsOn,
      endsOn: v.endsOn || null,
      location: v.location?.trim() || null,
      trainer: v.trainer?.trim() || null,
      note: v.note?.trim() || null,
    });
    if (error) return void message.error(error);
    message.success('Đã tạo khóa đào tạo');
    setCreating(false);
    list.reload();
  }

  return (
    <>
      <Space wrap style={{ marginBottom: 12 }}>
        <Select
          allowClear
          placeholder="Trạng thái"
          style={{ width: 170 }}
          value={status}
          onChange={(v) => (setStatus(v), setPage(1))}
          options={(Object.keys(COURSE_STATUS) as Course['status'][]).map((k) => ({
            value: k,
            label: COURSE_STATUS[k][0],
          }))}
        />
        <Button type={noAtt ? 'primary' : 'default'} onClick={() => setNoAtt(!noAtt)}>
          {withCount('Sắp diễn ra, chưa có người đăng ký', nNoAtt)}
        </Button>
        {canWrite ? (
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              form.resetFields();
              setCreating(true);
            }}
          >
            Lập khóa đào tạo
          </Button>
        ) : null}
      </Space>
      {list.error ? <Tag color="red">{list.error}</Tag> : null}
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<Course>
          rowKey="id"
          size="middle"
          loading={list.loading}
          dataSource={(list.data?.items ?? []).filter(
            (c) =>
              !noAtt ||
              (c.status === 'planned' &&
                c.attendeeCount === 0 &&
                c.startsOn.slice(0, 10) <=
                  new Date(Date.now() + 14 * 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 10)),
          )}
          scroll={{ x: 'max-content' }}
          pagination={{
            current: page,
            pageSize: 50,
            total: list.data?.total ?? 0,
            showSizeChanger: false,
            onChange: setPage,
          }}
          columns={[
            { title: 'Khóa', render: (_, c) => <b>{c.title}</b> },
            { title: 'Cấp chứng chỉ', render: (_, c) => c.typeName ?? '–' },
            { title: 'Bắt đầu', render: (_, c) => fmt(c.startsOn) },
            { title: 'Kết thúc', render: (_, c) => fmt(c.endsOn) },
            { title: 'Địa điểm', render: (_, c) => c.location ?? '–' },
            { title: 'Giảng viên', render: (_, c) => c.trainer ?? '–' },
            { title: 'Người dự', dataIndex: 'attendeeCount', align: 'right' },
            { title: 'Đạt', dataIndex: 'passedCount', align: 'right' },
            {
              title: 'Trạng thái',
              render: (_, c) => <Tag color={COURSE_STATUS[c.status][1]}>{COURSE_STATUS[c.status][0]}</Tag>,
            },
            {
              title: '',
              fixed: 'right' as const,
              render: (_, c) => (
                <Button size="small" onClick={() => setOpenId(c.id)}>
                  Người dự và kết quả
                </Button>
              ),
            },
          ]}
        />
      </Card>
      <FormDrawer
        title="Lập khóa đào tạo"
        open={creating}
        onCancel={() => setCreating(false)}
        onOk={() => void create()}
        okText="Tạo"
        cancelText="Hủy"
      >
        <Form form={form} layout="vertical">
          <Form.Item name="title" label="Tên khóa" rules={[{ required: true, message: 'Nhập tên khóa' }]}>
            <Input maxLength={200} placeholder="Huấn luyện PCCC và CNCH đợt 1/2027" />
          </Form.Item>
          <Form.Item
            name="typeId"
            label="Chứng chỉ cấp khi đạt"
            extra="Người đạt được tự cấp chứng chỉ loại này, hạn theo thời hạn của loại."
          >
            <Select
              allowClear
              options={types.filter((t) => t.isActive).map((t) => ({ value: t.id, label: t.name }))}
            />
          </Form.Item>
          <Space>
            <Form.Item name="startsOn" label="Bắt đầu" rules={[{ required: true, message: 'Chọn ngày' }]}>
              <DateInput value="" onChange={() => undefined} />
            </Form.Item>
            <Form.Item name="endsOn" label="Kết thúc">
              <DateInput value="" onChange={() => undefined} allowClear />
            </Form.Item>
          </Space>
          <Form.Item name="location" label="Địa điểm">
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item name="trainer" label="Giảng viên / đơn vị huấn luyện">
            <Input maxLength={150} />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea rows={2} maxLength={500} />
          </Form.Item>
        </Form>
      </FormDrawer>
      <CourseDrawer id={openId} canWrite={canWrite} onClose={() => setOpenId(null)} onChanged={list.reload} />
    </>
  );
}

function CourseDrawer({
  id,
  canWrite,
  onClose,
  onChanged,
}: {
  id: string | null;
  canWrite: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { message } = App.useApp();
  const detail = useApi<CourseDetail>(id ? `/api/training-courses/${id}` : null);
  const [adding, setAdding] = useState<string[]>([]);
  const c = id ? detail.data : null;

  async function act(err: string | null, ok?: string) {
    if (err) return void message.error(err);
    if (ok) message.success(ok);
    detail.reload();
    onChanged();
  }
  const setResult = (a: Attendee, result: Attendee['result']) =>
    sendJson('PATCH', `/api/training-courses/${id}/attendees/${a.employeeId}`, { result }).then((e) =>
      act(e, result === 'passed' && c?.typeId ? 'Đã ghi kết quả và cấp chứng chỉ' : undefined),
    );

  return (
    <Drawer
      open={id !== null}
      onClose={onClose}
      width={760}
      title={c?.title ?? 'Khóa đào tạo'}
      destroyOnHidden
    >
      {c ? (
        <>
          <Space wrap style={{ marginBottom: 12 }}>
            <Tag color={COURSE_STATUS[c.status][1]}>{COURSE_STATUS[c.status][0]}</Tag>
            <span>
              {fmt(c.startsOn)}
              {c.endsOn ? ` – ${fmt(c.endsOn)}` : ''}
            </span>
            {c.typeName ? <span>· Cấp: {c.typeName}</span> : null}
            {canWrite ? (
              <Select
                size="small"
                value={c.status}
                style={{ width: 130 }}
                onChange={(status) =>
                  void sendJson('PATCH', `/api/training-courses/${c.id}`, { status }).then((e) => act(e))
                }
                options={(Object.keys(COURSE_STATUS) as Course['status'][]).map((k) => ({
                  value: k,
                  label: COURSE_STATUS[k][0],
                }))}
              />
            ) : null}
          </Space>
          {canWrite && c.status !== 'cancelled' ? (
            <Space.Compact style={{ width: '100%', marginBottom: 12 }}>
              <EmployeeSelect
                multiple
                value={adding}
                onChange={(v) => setAdding(v as string[])}
                placeholder="Thêm người dự: gõ tên hoặc mã"
              />
              <Button
                type="primary"
                disabled={!adding.length}
                onClick={() =>
                  void postJson(`/api/training-courses/${c.id}/attendees`, { employeeIds: adding }).then(
                    ({ error }) => {
                      if (!error) setAdding([]);
                      return act(error, 'Đã thêm');
                    },
                  )
                }
              >
                Thêm
              </Button>
            </Space.Compact>
          ) : null}
          <Table<Attendee>
            rowKey="employeeId"
            size="small"
            pagination={false}
            dataSource={c.attendees}
            columns={[
              { title: 'Nhân viên', render: (_, a) => <b>{a.employeeName}</b> },
              { title: 'Mã', dataIndex: 'employeeCode' },
              { title: 'Đơn vị', dataIndex: 'orgUnitName' },
              {
                title: 'Kết quả',
                render: (_, a) =>
                  canWrite && c.status !== 'cancelled' ? (
                    <Select
                      size="small"
                      value={a.result}
                      style={{ width: 120 }}
                      onChange={(r) => void setResult(a, r)}
                      options={(Object.keys(RESULT_LABEL) as Attendee['result'][]).map((k) => ({
                        value: k,
                        label: RESULT_LABEL[k][0],
                      }))}
                    />
                  ) : (
                    <Tag color={RESULT_LABEL[a.result][1]}>{RESULT_LABEL[a.result][0]}</Tag>
                  ),
              },
              {
                title: 'Điểm',
                render: (_, a) =>
                  canWrite ? (
                    <InputNumber
                      size="small"
                      min={0}
                      max={100}
                      defaultValue={a.score ?? undefined}
                      style={{ width: 70 }}
                      onBlur={(e) => {
                        const n = e.target.value === '' ? null : Number(e.target.value);
                        if (n !== a.score)
                          void sendJson('PATCH', `/api/training-courses/${c.id}/attendees/${a.employeeId}`, {
                            score: n,
                          }).then((er) => act(er));
                      }}
                    />
                  ) : (
                    (a.score ?? '–')
                  ),
              },
              { title: 'Chứng chỉ đến', render: (_, a) => fmt(a.certificateExpiresOn) },
              ...(canWrite
                ? [
                    {
                      title: '',
                      fixed: 'right' as const,
                      render: (_: unknown, a: Attendee) => (
                        <Popconfirm
                          title="Bỏ người này khỏi khóa?"
                          okText="Bỏ"
                          cancelText="Hủy"
                          onConfirm={() =>
                            void sendJson(
                              'DELETE',
                              `/api/training-courses/${c.id}/attendees/${a.employeeId}`,
                            ).then((e) => act(e))
                          }
                        >
                          <Button size="small" danger>
                            Bỏ
                          </Button>
                        </Popconfirm>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </>
      ) : null}
    </Drawer>
  );
}
