'use client';

import { STAFF_FLAG_LABEL, type StaffConfig } from '@bvsv/shared';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Input,
  InputNumber,
  Modal,
  Radio,
  Space,
  Table,
  Tabs,
  Tag,
  Select,
} from 'antd';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { SiteGeoPicker } from '../../../components/catalog/site-geo-picker';
import { distanceText, PunchLocation } from '../../../components/reports/punch-location';
import { RangeBar } from '../../../components/reports/range-bar';
import { PageHeader, StateNote } from '../../../components/ui';
import { apiFetch } from '../../../lib/auth';
import { hm } from '../../../lib/field-board';
import { addDays, todayVN, validRange } from '../../../lib/report';
import { sendJson, useApi, readError } from '../../../lib/use-api';

type Workplace = {
  address: string;
  lat: number;
  lng: number;
  startTime: string | null;
  endTime: string | null;
  radiusM: number | null;
  allowOutside: boolean;
};
type Unit = { orgUnitId: string; name: string; workplace: Workplace | null };

const DAYS = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ value: d, label: d === 7 ? 'CN' : `T${d + 1}` }));
const km = (m: number) => `${(m / 1000).toLocaleString('vi-VN')} km`;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-[13px] font-semibold">
      {label}
      <div className="mt-1 font-normal">{children}</div>
    </label>
  );
}

function ConfigCard() {
  const res = useApi<StaffConfig>('/api/staff-attendance/config');
  const users = useApi<{ id: string; username: string; fullName: string }[]>(
    '/api/staff-attendance/recipients',
  );
  const [c, setC] = useState<StaffConfig | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (res.data) setC(res.data);
  }, [res.data]);
  if (!c) return <StateNote loading={res.loading} error={res.error} />;
  const set = (p: Partial<StaffConfig>) => {
    setMsg(null);
    setC({ ...c, ...p });
  };
  async function save() {
    const e = await sendJson('PUT', '/api/staff-attendance/config', c);
    setMsg(e ? { ok: false, text: e } : { ok: true, text: 'Đã lưu' });
    if (!e) res.reload();
  }
  return (
    <div className="space-y-3">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Giờ làm việc">
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
              <Field label="Giờ vào">
                <Input type="time" value={c.startTime} onChange={(e) => set({ startTime: e.target.value })} />
              </Field>
              <Field label="Giờ ra">
                <Input type="time" value={c.endTime} onChange={(e) => set({ endTime: e.target.value })} />
              </Field>
            </div>
            <Field label="Cho phép muộn (phút)">
              <InputNumber
                min={0}
                max={240}
                value={c.lateAfterMin}
                onChange={(v) => set({ lateAfterMin: v ?? 0 })}
                style={{ width: '100%' }}
              />
            </Field>
            <Field label="Ngày làm việc">
              <Checkbox.Group
                options={DAYS}
                value={c.workdays}
                onChange={(v) => set({ workdays: v as number[] })}
              />
            </Field>
          </Space>
        </Card>
        <Card title="Hình thức chấm">
          <Radio.Group
            value={c.method}
            onChange={(e) => set({ method: e.target.value as 'face' | 'button' })}
          >
            <Space direction="vertical">
              <Radio value="face">
                <b>Khuôn mặt (mặc định)</b>
                <div className="text-muted text-[12.5px]">Chụp ảnh, máy chủ so với ảnh đã duyệt.</div>
              </Radio>
              <Radio value="button">
                <b>Bấm nút Check in</b>
                <div className="text-muted text-[12.5px]">Chỉ ghi giờ và vị trí.</div>
              </Radio>
            </Space>
          </Radio.Group>
        </Card>
        <Card title="Cự ly cho phép">
          <Field label="Khoảng cách tối đa từ nơi làm việc">
            <InputNumber
              min={0.01}
              max={1000}
              step={1}
              addonAfter="km"
              value={c.radiusM / 1000}
              onChange={(v) => set({ radiusM: Math.round((v ?? 30) * 1000) })}
              style={{ width: '100%' }}
            />
          </Field>
          <p className="text-muted mt-3 text-[12.5px]">
            Đi trễ hoặc ở ngoài cự ly vẫn chấm được và tính đủ công; chỉ ghi vào nhật ký để quản lý biết. Muốn
            chặn chấm ngoài vị trí thì bỏ chọn <b>Cho phép</b> ở đơn vị đó trong bảng bên dưới.
          </p>
        </Card>
      </div>
      <Card title="Người nhận thông báo">
        <p className="text-muted mb-2 text-[12.5px]">
          Nhận chuông và thông báo đẩy khi có lượt tự chấm <b>ngoài vị trí</b> hoặc{' '}
          <b>khuôn mặt không khớp / chưa chắc khớp</b>. Để trống thì không gửi.
        </p>
        <Select
          mode="multiple"
          style={{ width: '100%' }}
          placeholder="Chọn tài khoản nhận"
          loading={users.loading}
          optionFilterProp="label"
          value={c.notifyUserIds}
          onChange={(v: string[]) => set({ notifyUserIds: v })}
          options={(users.data ?? []).map((u) => ({ value: u.id, label: `${u.fullName} (${u.username})` }))}
        />
      </Card>
      <Space>
        <Button type="primary" onClick={() => void save()}>
          Lưu cấu hình
        </Button>
        {msg ? <span className={msg.ok ? 'text-green-700' : 'text-red-700'}>{msg.text}</span> : null}
      </Space>
    </div>
  );
}

function WorkplaceForm({ unit, onClose }: { unit: Unit; onClose: (saved: boolean) => void }) {
  const w = unit.workplace;
  const [address, setAddress] = useState(w?.address ?? '');
  const [lat, setLat] = useState<number | null>(w?.lat ?? null);
  const [lng, setLng] = useState<number | null>(w?.lng ?? null);
  const [startTime, setStart] = useState(w?.startTime ?? '');
  const [endTime, setEnd] = useState(w?.endTime ?? '');
  const [radiusKm, setRadius] = useState<number | null>(w?.radiusM ? w.radiusM / 1000 : null);
  const [allowOutside, setAllowOutside] = useState(w?.allowOutside ?? true);
  const [err, setErr] = useState('');
  async function save() {
    if (lat === null || lng === null) return setErr('Cần tọa độ: tìm theo địa chỉ hoặc nhập tay.');
    const e = await sendJson('PUT', `/api/staff-attendance/workplaces/${unit.orgUnitId}`, {
      address,
      lat,
      lng,
      startTime: startTime || null,
      endTime: endTime || null,
      radiusM: radiusKm ? Math.round(radiusKm * 1000) : null,
      allowOutside,
    });
    if (e) return setErr(e);
    onClose(true);
  }
  return (
    <Modal
      open
      title={`Nơi làm việc của ${unit.name}`}
      okText="Lưu"
      cancelText="Đóng"
      onOk={() => void save()}
      onCancel={() => onClose(false)}
      destroyOnHidden
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Field label="Địa chỉ">
          <Input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={255} />
        </Field>
        <SiteGeoPicker
          address={address}
          lat={lat}
          lng={lng}
          radiusM={radiusKm ? radiusKm * 1000 : 30_000}
          onChange={(p) => {
            setLat(p.lat);
            setLng(p.lng);
          }}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Vĩ độ">
            <InputNumber value={lat} onChange={setLat} style={{ width: '100%' }} />
          </Field>
          <Field label="Kinh độ">
            <InputNumber value={lng} onChange={setLng} style={{ width: '100%' }} />
          </Field>
          <Field label="Giờ vào riêng">
            <Input type="time" value={startTime} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Giờ ra riêng">
            <Input type="time" value={endTime} onChange={(e) => setEnd(e.target.value)} />
          </Field>
          <Field label="Cự ly riêng (km)">
            <InputNumber min={0.01} value={radiusKm} onChange={setRadius} style={{ width: '100%' }} />
          </Field>
        </div>
        <p className="text-muted text-[12.5px]">Giờ và cự ly để trống thì theo cấu hình chung.</p>
        <Checkbox checked={allowOutside} onChange={(e) => setAllowOutside(e.target.checked)}>
          Cho phép chấm công khi ở ngoài vị trí (bỏ chọn thì chặn)
        </Checkbox>
        {err ? <Alert type="error" message={err} /> : null}
      </Space>
    </Modal>
  );
}

function Workplaces() {
  const res = useApi<{ items: Unit[] }>('/api/staff-attendance/workplaces');
  const [edit, setEdit] = useState<Unit | null>(null);
  const [err, setErr] = useState('');
  async function allow(u: Unit, allowOutside: boolean) {
    const e = await sendJson('PUT', `/api/staff-attendance/workplaces/${u.orgUnitId}`, {
      ...u.workplace,
      allowOutside,
    });
    setErr(e ?? '');
    res.reload();
  }
  return (
    <Card title="Nơi làm việc theo đơn vị" style={{ marginTop: 16 }}>
      <p className="text-muted mb-3 text-[13px]">
        Cự ly được đo từ đây. Đơn vị con không khai thì dùng của đơn vị cha.
      </p>
      <StateNote loading={res.loading && !res.data} error={res.error} />
      {err ? <Alert type="error" message={err} style={{ marginBottom: 12 }} /> : null}
      <Table
        size="small"
        rowKey="orgUnitId"
        dataSource={res.data?.items ?? []}
        pagination={false}
        scroll={{ x: 850 }}
        columns={[
          { title: 'Đơn vị', dataIndex: 'name' },
          { title: 'Địa chỉ', render: (_, u) => u.workplace?.address || '' },
          {
            title: 'Tọa độ',
            render: (_, u) => (u.workplace ? <Tag color="green">Đã đặt</Tag> : <Tag>Theo cấp trên</Tag>),
          },
          {
            title: 'Giờ làm',
            render: (_, u) =>
              u.workplace?.startTime ? `${u.workplace.startTime}–${u.workplace.endTime}` : 'Theo chung',
          },
          {
            title: 'Cự ly',
            render: (_, u) => (u.workplace?.radiusM ? km(u.workplace.radiusM) : 'Theo chung'),
          },
          {
            title: 'Chấm ngoài vị trí',
            render: (_, u) =>
              u.workplace ? (
                <Checkbox
                  checked={u.workplace.allowOutside}
                  onChange={(e) => void allow(u, e.target.checked)}
                >
                  Cho phép
                </Checkbox>
              ) : (
                <span className="text-muted">Theo cấp trên</span>
              ),
          },
          {
            title: '',
            render: (_, u) => (
              <Space>
                <Button type="link" onClick={() => setEdit(u)}>
                  {u.workplace ? 'Sửa' : 'Khai báo'}
                </Button>
                {u.workplace ? (
                  <Button
                    type="link"
                    danger
                    onClick={() =>
                      Modal.confirm({
                        title: `Bỏ nơi làm việc của ${u.name}?`,
                        okText: 'Bỏ',
                        cancelText: 'Đóng',
                        onOk: async () => {
                          await sendJson('DELETE', `/api/staff-attendance/workplaces/${u.orgUnitId}`);
                          res.reload();
                        },
                      })
                    }
                  >
                    Bỏ
                  </Button>
                ) : null}
              </Space>
            ),
          },
        ]}
      />
      {edit ? (
        <WorkplaceForm
          unit={edit}
          onClose={(saved) => {
            setEdit(null);
            if (saved) res.reload();
          }}
        />
      ) : null}
    </Card>
  );
}

type Punch = {
  id: string;
  at: string;
  hasPhoto: boolean;
  distanceM: number | null;
  flags: string[];
} | null;
type LogRow = {
  employeeId: string;
  fullName: string;
  staffNo: string | null;
  unit: string;
  date: string;
  in: Punch;
  out: Punch;
  flags: string[];
  workUnits: number;
};

/** Ảnh cần token nên tải bằng apiFetch. */
function AuthImage({ src, alt }: { src: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let obj: string | null = null;
    void apiFetch(src)
      .then(async (r) => {
        if (!r.ok || !alive) return;
        obj = URL.createObjectURL(await r.blob());
        setUrl(obj);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (obj) URL.revokeObjectURL(obj);
    };
  }, [src]);
  return url ? (
    <img src={url} alt={alt} className="max-h-72 w-full rounded-md object-contain" />
  ) : (
    <div className="text-muted grid h-40 place-items-center text-[13px]">Không có ảnh</div>
  );
}

function Log() {
  const [from, setFrom] = useState(() => `${todayVN().slice(0, 8)}01`);
  const [to, setTo] = useState(todayVN);
  const [onlyNotes, setOnlyNotes] = useState(false);
  const [q, setQ] = useState('');
  const [detail, setDetail] = useState<{ punch: NonNullable<Punch>; title: string } | null>(null);
  const res = useApi<{ items: LogRow[] }>(
    validRange(from, to) && addDays(from, 62) >= to
      ? `/api/staff-attendance/log?from=${from}&to=${to}`
      : null,
  );
  const all = res.data?.items ?? [];
  const rows = all.filter(
    (r) =>
      (!onlyNotes || r.flags.length > 0) &&
      (!q || r.fullName.toLocaleLowerCase('vi').includes(q.toLocaleLowerCase('vi'))),
  );
  const days = rows.reduce((n, r) => n + r.workUnits, 0);
  const count = (flag: string) => rows.filter((r) => r.flags.includes(flag)).length;
  const time = (p: Punch, title: string) =>
    !p ? (
      '—'
    ) : (
      <Button type="link" style={{ padding: 0 }} onClick={() => setDetail({ punch: p, title })}>
        {hm(p.at)}
      </Button>
    );
  /** Ghi chú "Ngoài vị trí" bấm được: mở đúng lượt bị lệch. */
  const offSite = (r: LogRow) => [r.in, r.out].find((p) => p?.flags.includes('out_of_range')) ?? null;
  return (
    <>
      <RangeBar from={from} to={to} onChange={(a, b) => (setFrom(a), setTo(b))} />
      <Space wrap style={{ marginBottom: 12 }}>
        <Input.Search placeholder="Tìm theo tên" allowClear onChange={(e) => setQ(e.target.value)} />
        <Checkbox checked={onlyNotes} onChange={(e) => setOnlyNotes(e.target.checked)}>
          Chỉ ngày có ghi chú
        </Checkbox>
        <span className="text-muted text-[13px]">
          {days} công · {count('late')} lượt trễ · {count('out_of_range')} ngoài vị trí
        </span>
      </Space>
      <StateNote loading={res.loading && !res.data} error={res.error} />
      <Table
        size="small"
        rowKey={(r) => `${r.date}|${r.employeeId}`}
        dataSource={rows}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: 760 }}
        columns={[
          {
            title: 'Ngày',
            fixed: 'left',
            width: 64,
            render: (_, r) => `${r.date.slice(8)}/${r.date.slice(5, 7)}`,
          },
          { title: 'Nhân viên', dataIndex: 'fullName', fixed: 'left', width: 120 },
          { title: 'Đơn vị', dataIndex: 'unit' },
          { title: 'Vào', render: (_, r) => time(r.in, `${r.fullName}, vào ${r.date}`) },
          { title: 'Ra', render: (_, r) => time(r.out, `${r.fullName}, ra ${r.date}`) },
          { title: 'Công', dataIndex: 'workUnits' },
          {
            title: 'Ghi chú',
            render: (_, r) =>
              r.flags.map((f) => {
                const off = f === 'out_of_range' ? offSite(r) : null;
                return off ? (
                  <Tag
                    key={f}
                    color="volcano"
                    style={{ cursor: 'pointer' }}
                    onClick={() => setDetail({ punch: off, title: `${r.fullName}, ${r.date}` })}
                  >
                    {STAFF_FLAG_LABEL[f]}
                    {off.distanceM !== null ? ` ${distanceText(off.distanceM)}` : ''} ›
                  </Tag>
                ) : (
                  <Tag key={f} color={f === 'face_mismatch' ? 'red' : 'gold'}>
                    {STAFF_FLAG_LABEL[f] ?? f}
                  </Tag>
                );
              }),
          },
        ]}
      />
      {detail ? (
        <Modal open title={detail.title} footer={null} onCancel={() => setDetail(null)} destroyOnHidden>
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <PunchLocation punchId={detail.punch.id} />
            {detail.punch.hasPhoto ? (
              <AuthImage src={`/api/staff-attendance/punches/${detail.punch.id}/photo`} alt={detail.title} />
            ) : null}
          </Space>
        </Modal>
      ) : null}
    </>
  );
}

type FaceRequest = {
  id: string;
  photoIds: string[];
  replaces: boolean;
  fullName: string;
  staffNo: string | null;
  unit: string;
  hasProfilePhoto: boolean;
};

type Recheck = { cleared: number; unmatched: number; noPhoto: number };

function FaceRequests() {
  const res = useApi<{ items: FaceRequest[] }>('/api/staff-attendance/face-requests');
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  /** Duyệt hoặc đối chiếu lại đều trả số lượt cũ được gỡ nhãn. */
  async function run(path: string, body: object) {
    setBusy(true);
    setErr('');
    setNote('');
    try {
      const r = await apiFetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) setErr(await readError(r));
      else {
        const j = (await r.json()) as Partial<Recheck> & { recheck?: Recheck | null };
        const c = j.recheck ?? (j.cleared === undefined ? null : (j as Recheck));
        if (c)
          setNote(
            `Đã gỡ nhãn “Chưa đối chiếu mặt” ở ${c.cleared} lượt chấm cũ.` +
              (c.unmatched ? ` ${c.unmatched} lượt ảnh không khớp nên giữ nhãn.` : '') +
              (c.noPhoto ? ` ${c.noPhoto} lượt không lưu ảnh.` : ''),
          );
      }
    } catch {
      setErr('Không kết nối được máy chủ.');
    }
    setBusy(false);
    res.reload();
  }
  const decide = (id: string, approve: boolean) =>
    run(`/api/staff-attendance/face-requests/${id}`, { approve });
  const items = res.data?.items ?? [];
  return (
    <>
      <StateNote loading={res.loading && !res.data} error={res.error} />
      {err ? <Alert type="error" message={err} style={{ marginBottom: 12 }} /> : null}
      {note ? <Alert type="success" message={note} style={{ marginBottom: 12 }} /> : null}
      <Button
        loading={busy}
        style={{ marginBottom: 12 }}
        onClick={() => void run('/api/staff-attendance/face-recheck', {})}
      >
        Đối chiếu lại lượt chấm cũ
      </Button>
      {res.data && !items.length ? <p className="text-muted">Không có ảnh nào chờ duyệt.</p> : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((r) => (
          <Card key={r.id} size="small" title={`${r.fullName} · ${r.unit}`}>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="text-muted mb-1 text-[12px]">Ảnh vừa gửi</div>
                <AuthImage src={`/api/staff-attendance/face-requests/${r.id}/photo`} alt="Ảnh vừa gửi" />
              </div>
              <div>
                <div className="text-muted mb-1 text-[12px]">Ảnh hồ sơ</div>
                {r.hasProfilePhoto ? (
                  <AuthImage
                    src={`/api/staff-attendance/face-requests/${r.id}/photo?profile=1`}
                    alt="Ảnh hồ sơ"
                  />
                ) : (
                  <div className="text-muted grid h-40 place-items-center text-[13px]">Chưa có</div>
                )}
              </div>
            </div>
            {r.photoIds.length > 1 ? (
              <>
                <div className="text-muted mt-2 mb-1 text-[12px]">Các góc khác ({r.photoIds.length - 1})</div>
                <div className="grid grid-cols-4 gap-2">
                  {r.photoIds.slice(1).map((id) => (
                    <AuthImage
                      key={id}
                      src={`/api/staff-attendance/face-requests/${id}/photo`}
                      alt="Góc khác"
                    />
                  ))}
                </div>
              </>
            ) : null}
            {r.replaces ? (
              <p className="mt-2 text-[12px] text-amber-700">
                Người này đang có ảnh đã duyệt. Duyệt sẽ thay bằng bộ ảnh mới.
              </p>
            ) : null}
            <Space style={{ marginTop: 12 }}>
              <Button type="primary" onClick={() => void decide(r.id, true)}>
                Duyệt
              </Button>
              <Button danger onClick={() => void decide(r.id, false)}>
                Từ chối
              </Button>
            </Space>
          </Card>
        ))}
      </div>
    </>
  );
}

export default function StaffAttendancePage() {
  const { can } = useAuth();
  const items = [
    can('reports.read') && { key: 'log', label: 'Nhật ký', children: <Log /> },
    can('rules.write') && {
      key: 'config',
      label: 'Cấu hình',
      children: (
        <>
          <ConfigCard />
          <Workplaces />
        </>
      ),
    },
    can('people.write') && { key: 'faces', label: 'Duyệt ảnh mặt', children: <FaceRequests /> },
  ].filter((x) => x !== false);
  return (
    <>
      <PageHeader
        title="Chấm công nhân viên"
        sub="Cán bộ, nhân viên tự chấm trên điện thoại. Bảo vệ tại mục tiêu vẫn theo lịch ca."
      />
      {items.length ? (
        <Tabs items={items} />
      ) : (
        <Alert type="info" message="Bạn không có quyền xem mục này." />
      )}
    </>
  );
}
