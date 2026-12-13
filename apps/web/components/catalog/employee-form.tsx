'use client';

import { Collapse, Descriptions } from 'antd';
import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../../lib/auth';
import { downscale } from '../../lib/punch';
import { readError, sendJson, useApi } from '../../lib/use-api';
import { useAuth } from '../auth-provider';
import { BranchSelect, Field, FormActions, FormError, Modal } from '../form';
import { Select } from '../select';

type Kind = 'official' | 'probation' | 'seasonal';
type Status = 'active' | 'suspended' | 'resigned' | 'abandoned';
const KIND: Record<Kind, string> = { official: 'Chính thức', probation: 'Thử việc', seasonal: 'Thời vụ' };
const STATUS: Record<Status, string> = {
  active: 'Đang làm',
  suspended: 'Tạm ngưng',
  resigned: 'Đã nghỉ',
  abandoned: 'Nghỉ ngang',
};
const today = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86400_000).toISOString().slice(0, 10);

/** Thêm nhân sự mới. CCCD là mã nhân viên và không sửa được sau khi tạo. */
export function EmployeeCreateForm({
  onClose,
  onSaved,
  onboarding = false,
}: {
  onClose: () => void;
  onSaved: () => void;
  /** Tạo hồ sơ chờ duyệt (tiếp nhận nhân sự mới) thay vì vào làm ngay. */
  onboarding?: boolean;
}) {
  // Người có quyền ghi được chọn duyệt luôn: hồ sơ vào làm ngay, không qua bước chờ duyệt.
  const [direct, setDirect] = useState(false);
  const [f, setF] = useState({
    fullName: '',
    cccd: '',
    dob: '',
    gender: '',
    phone: '',
    hometown: '',
    orgUnitId: '',
    title: '',
    kind: 'official' as Kind,
    startDate: today(),
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const opt = (v: string) => (v.trim() ? v.trim() : undefined);
    const error = await sendJson('POST', '/api/employees', {
      fullName: f.fullName.trim(),
      cccd: f.cccd.trim(),
      dob: opt(f.dob),
      gender: opt(f.gender),
      phone: opt(f.phone),
      hometown: opt(f.hometown),
      orgUnitId: f.orgUnitId,
      title: opt(f.title),
      kind: f.kind,
      startDate: f.startDate,
      ...(onboarding && !direct ? { onboarding: true } : {}),
    });
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }

  return (
    <Modal title={onboarding ? 'Tiếp nhận hồ sơ nhân sự mới' : 'Thêm nhân sự'} onClose={onClose} wide>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Họ tên">
          <input className="input" value={f.fullName} onChange={set('fullName')} maxLength={191} required />
        </Field>
        <Field label="Số CCCD (mã nhân viên)" hint="9 hoặc 12 chữ số">
          <input
            className="input"
            inputMode="numeric"
            value={f.cccd}
            onChange={set('cccd')}
            pattern="\d{9}|\d{12}"
            required
          />
        </Field>
        <Field label="Ngày sinh">
          <input className="input" type="date" value={f.dob} onChange={set('dob')} />
        </Field>
        <Field label="Giới tính">
          <Select className="input" value={f.gender} onChange={set('gender')}>
            <option value="">—</option>
            <option value="Nam">Nam</option>
            <option value="Nữ">Nữ</option>
          </Select>
        </Field>
        <Field label="Số điện thoại">
          <input className="input" inputMode="tel" value={f.phone} onChange={set('phone')} maxLength={20} />
        </Field>
        <Field label="Quê quán">
          <input className="input" value={f.hometown} onChange={set('hometown')} maxLength={255} />
        </Field>
        <Field label="Chi nhánh">
          <BranchSelect
            value={f.orgUnitId}
            onChange={(v) => setF((x) => ({ ...x, orgUnitId: v }))}
            required
          />
        </Field>
        <Field label="Chức danh">
          <input className="input" value={f.title} onChange={set('title')} maxLength={100} />
        </Field>
        <Field label="Loại hợp đồng">
          <Select className="input" value={f.kind} onChange={set('kind')}>
            {Object.entries(KIND).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Ngày bắt đầu làm việc">
          <input className="input" type="date" value={f.startDate} onChange={set('startDate')} required />
        </Field>
        {onboarding ? (
          <label className="flex items-center gap-2 text-[14px] sm:col-span-2">
            <input type="checkbox" checked={direct} onChange={(e) => setDirect(e.target.checked)} />
            Duyệt luôn và cho vào làm ngay (bỏ qua bước chờ duyệt)
          </label>
        ) : null}
        <FormError text={err} />
        <FormActions
          busy={busy}
          onCancel={onClose}
          submit={onboarding && !direct ? 'Gửi hồ sơ chờ duyệt' : 'Tạo nhân sự'}
        />
      </form>
    </Modal>
  );
}

type Detail = {
  id: string;
  fullName: string;
  title: string | null;
  kind: Kind;
  status: Status;
  shiftRule: 'any' | 'prefer' | 'only';
  preferredShiftId: string | null;
  orgUnit: { id: string; name: string };
  phone: string | null;
  dob: string | null;
  education: string | null;
  cccdIssuedAt: string | null;
  cccdIssuedPlace: string | null;
  permanentAddress: string | null;
  hasPhoto: boolean;
  assignments: {
    id: string;
    site: { id: string; code: string; name: string };
    postId: string | null;
    fromDate: string;
    toDate: string | null;
  }[];
};
type SiteOpt = { id: string; code: string; name: string };
type PostOpt = { id: string; name: string };

/** Sửa nhân sự: vị trí công tác ở đầu, rồi thông tin cá nhân (kèm ảnh), rồi ca theo hợp đồng. */
export function EmployeeEditForm({
  employeeId,
  onClose,
  onSaved,
  onRefresh,
}: {
  employeeId: string;
  onClose: () => void;
  onSaved: () => void;
  onRefresh: () => void;
}) {
  const [d, setD] = useState<Detail | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const { can } = useAuth();
  const sens = can('people.sensitive.read');
  const [f, setF] = useState({
    title: '',
    kind: 'official' as Kind,
    status: 'active' as Status,
    orgUnitId: '',
    shiftRule: 'any' as 'any' | 'prefer' | 'only',
    preferredShiftId: '',
    ...PERSON_EMPTY,
  });
  const shifts =
    useApi<
      { id: string; code: string; name: string; startTime: string; endTime: string; isActive: boolean }[]
    >('/api/shift-templates');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const setP = (k: keyof typeof PERSON_EMPTY) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  async function load() {
    try {
      const res = await apiFetch(`/api/employees/${employeeId}`);
      if (!res.ok) return setLoadErr(await readError(res));
      const e = (await res.json()) as Detail;
      setD(e);
      // Chỉ nạp lại biểu mẫu lần đầu, để không mất chữ đang gõ khi ảnh hoặc biên chế đổi.
      setF((x) =>
        x.orgUnitId
          ? x
          : {
              title: e.title ?? '',
              kind: e.kind,
              status: e.status,
              orgUnitId: e.orgUnit.id,
              shiftRule: e.shiftRule ?? 'any',
              preferredShiftId: e.preferredShiftId ?? '',
              phone: e.phone ?? '',
              dob: e.dob ?? '',
              education: e.education ?? '',
              cccdIssuedAt: e.cccdIssuedAt ?? '',
              cccdIssuedPlace: e.cccdIssuedPlace ?? '',
              permanentAddress: e.permanentAddress ?? '',
            },
      );
    } catch {
      setLoadErr('Không kết nối được máy chủ.');
    }
  }
  useEffect(() => {
    void load();
  }, [employeeId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!d) return;
    const leaving = f.status === 'resigned' || f.status === 'abandoned';
    if (
      leaving &&
      d.status !== f.status &&
      !window.confirm('Nghỉ việc sẽ kết thúc biên chế và vô hiệu thẻ QR. Tiếp tục?')
    )
      return;
    setBusy(true);
    const error = await sendJson('PATCH', `/api/employees/${employeeId}`, {
      title: f.title.trim() || null,
      kind: f.kind,
      status: f.status,
      orgUnitId: f.orgUnitId,
      shiftRule: f.shiftRule,
      preferredShiftId: f.shiftRule === 'any' ? null : f.preferredShiftId || null,
      phone: f.phone.trim() || null,
      dob: f.dob || null,
      education: f.education.trim() || null,
      cccdIssuedAt: f.cccdIssuedAt || null,
      cccdIssuedPlace: f.cccdIssuedPlace.trim() || null,
      ...(sens ? { permanentAddress: f.permanentAddress.trim() || null } : {}),
    });
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }
  const changed = () => {
    void load();
    onRefresh();
  };

  return (
    <Modal title={d ? `Sửa nhân sự · ${d.fullName}` : 'Sửa nhân sự'} onClose={onClose} wide>
      {loadErr ? <FormError text={loadErr} /> : null}
      {!d && !loadErr ? <p className="hud">Đang tải…</p> : null}
      {d ? (
        <form onSubmit={submit} className="space-y-5">
          <section>
            <h3 className="mb-2 text-base font-semibold">Vị trí công tác</h3>
            <CurrentPosition detail={d} />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Chi nhánh (đổi để điều chuyển đơn vị)">
                <BranchSelect
                  value={f.orgUnitId}
                  onChange={(v) => setF((x) => ({ ...x, orgUnitId: v }))}
                  required
                />
              </Field>
              <Field label="Chức vụ / chức danh">
                <input
                  className="input"
                  value={f.title}
                  maxLength={100}
                  onChange={(e) => setF((x) => ({ ...x, title: e.target.value }))}
                />
              </Field>
              <Field label="Loại hợp đồng">
                <Select
                  className="input"
                  value={f.kind}
                  onChange={(e) => setF((x) => ({ ...x, kind: e.target.value as Kind }))}
                >
                  {Object.entries(KIND).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Trạng thái">
                <Select
                  className="input"
                  value={f.status}
                  onChange={(e) => setF((x) => ({ ...x, status: e.target.value as Status }))}
                >
                  {Object.entries(STATUS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Collapse
              className="mt-3"
              size="small"
              items={[
                {
                  key: 'assign',
                  label: 'Mục tiêu và vị trí gác: gán, điều chuyển, lịch sử biên chế',
                  children: <AssignmentsSection detail={d} onChanged={changed} />,
                },
              ]}
            />
          </section>

          <section>
            <h3 className="mb-2 text-base font-semibold">Thông tin cá nhân</h3>
            <div className="flex flex-col gap-4 sm:flex-row">
              <PhotoSection
                employeeId={employeeId}
                hasPhoto={d.hasPhoto}
                onChanged={changed}
                onBusy={setPhotoBusy}
              />
              <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
                <Field label="Ngày sinh">
                  <input type="date" className="input" value={f.dob} onChange={setP('dob')} />
                </Field>
                <Field label="Số điện thoại">
                  <input className="input" value={f.phone} maxLength={20} onChange={setP('phone')} />
                </Field>
                <Field label="CCCD cấp ngày">
                  <input
                    type="date"
                    className="input"
                    value={f.cccdIssuedAt}
                    onChange={setP('cccdIssuedAt')}
                  />
                </Field>
                <Field label="Nơi cấp">
                  <input
                    className="input"
                    value={f.cccdIssuedPlace}
                    maxLength={255}
                    onChange={setP('cccdIssuedPlace')}
                  />
                </Field>
                <Field label="Trình độ văn hóa" hint="vd. 12/12">
                  <input className="input" value={f.education} maxLength={50} onChange={setP('education')} />
                </Field>
                {sens ? (
                  <Field label="Địa chỉ thường trú" full>
                    <input
                      className="input"
                      value={f.permanentAddress}
                      maxLength={255}
                      onChange={setP('permanentAddress')}
                    />
                  </Field>
                ) : null}
              </div>
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-base font-semibold">Ca theo hợp đồng</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Ràng buộc ca" hint="Dùng khi tự xếp ca theo định biên">
                <Select
                  className="input"
                  value={f.shiftRule}
                  onChange={(e) => setF((x) => ({ ...x, shiftRule: e.target.value as typeof f.shiftRule }))}
                >
                  <option value="any">Không ràng buộc</option>
                  <option value="prefer">Ưu tiên một ca</option>
                  <option value="only">Chỉ làm một ca</option>
                </Select>
              </Field>
              {f.shiftRule !== 'any' ? (
                <Field label="Ca">
                  <Select
                    className="input"
                    value={f.preferredShiftId}
                    required
                    onChange={(e) => setF((x) => ({ ...x, preferredShiftId: e.target.value }))}
                  >
                    <option value="">Chọn ca…</option>
                    {(shifts.data ?? [])
                      .filter((sh) => sh.isActive)
                      .map((sh) => (
                        <option key={sh.id} value={sh.id}>
                          {sh.name} ({sh.startTime}–{sh.endTime})
                        </option>
                      ))}
                  </Select>
                </Field>
              ) : null}
            </div>
          </section>
          <FormError text={err} />
          <FormActions busy={busy || photoBusy} onCancel={onClose} />
        </form>
      ) : null}
    </Modal>
  );
}

/** Dòng tóm tắt: mục tiêu, vị trí gác và ngày bắt đầu của biên chế đang mở. */
function CurrentPosition({ detail }: { detail: Detail }) {
  const open = detail.assignments.find((a) => !a.toDate || a.toDate >= today());
  const posts = useApi<PostOpt[]>(open ? `/api/sites/${open.site.id}/posts` : null);
  const post = open?.postId ? (posts.data ?? []).find((p) => p.id === open.postId)?.name : undefined;
  return (
    <Descriptions
      size="small"
      bordered
      column={{ xs: 1, sm: 2 }}
      items={[
        { key: 'o', label: 'Chi nhánh', children: detail.orgUnit.name },
        {
          key: 's',
          label: 'Mục tiêu',
          children: open ? `${open.site.name} (${open.site.code})` : 'Chưa gán mục tiêu',
        },
        { key: 'p', label: 'Vị trí gác', children: post ?? (open?.postId ? '…' : '–') },
        { key: 'f', label: 'Từ ngày', children: open?.fromDate ?? '–' },
      ]}
    />
  );
}

const PERSON_EMPTY = {
  phone: '',
  dob: '',
  education: '',
  cccdIssuedAt: '',
  cccdIssuedPlace: '',
  permanentAddress: '',
};

/** Ảnh chân dung 3x4 (in trong lệnh điều động), nằm cạnh thông tin cá nhân. */
function PhotoSection({
  employeeId,
  hasPhoto,
  onChanged,
  onBusy,
}: {
  employeeId: string;
  hasPhoto: boolean;
  onChanged: () => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!hasPhoto) return;
    let made: string | null = null;
    let alive = true;
    void (async () => {
      const res = await apiFetch(`/api/employees/${employeeId}/photo?v=${tick}`).catch(() => null);
      if (!res?.ok || !alive) return;
      made = URL.createObjectURL(await res.blob());
      setUrl(made);
    })();
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [employeeId, hasPhoto, tick]);

  async function upload(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) return setErr('Chỉ nhận tệp ảnh.');
    setBusy(true);
    onBusy?.(true);
    setOk('');
    try {
      // Thu nhỏ và chuyển JPEG trên trình duyệt (nhận cả ảnh lớn/HEIC từ điện thoại nếu trình duyệt đọc được).
      const img = await downscale(file, 1200).catch(() => null);
      if (!img) {
        setErr('Không đọc được ảnh này. Hãy chọn ảnh JPG hoặc PNG.');
        return;
      }
      const res = await apiFetch(`/api/employees/${employeeId}/photo`, {
        method: 'POST',
        headers: { 'content-type': 'image/jpeg' },
        body: img,
      });
      setErr(res.ok ? '' : await readError(res));
      if (res.ok) {
        setOk('Đã lưu ảnh mới');
        setTick((t) => t + 1);
        onChanged();
      }
    } catch {
      setErr('Không kết nối được máy chủ.');
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }

  return (
    <div className="flex shrink-0 flex-col items-center gap-2 sm:w-[110px]">
      <div className="flex h-[120px] w-[90px] items-center justify-center overflow-hidden rounded-md border border-dashed border-[var(--c-line)] text-xs text-muted">
        {url ? <img src={url} alt="Ảnh nhân sự" className="h-full w-full object-cover" /> : 'Chưa có ảnh'}
      </div>
      <label className={`btn cursor-pointer ${busy ? 'opacity-60' : ''}`}>
        {busy ? 'Đang tải…' : hasPhoto ? 'Đổi ảnh' : 'Tải ảnh'}
        <input
          type="file"
          accept="image/*"
          className="hidden"
          disabled={busy}
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
      <span className="text-center text-[11px] text-muted">Ảnh 3x4, rõ mặt</span>
      {err ? <span className="text-center text-[12px] text-red-700">{err}</span> : null}
      {ok && !err ? <span className="text-center text-[12px] text-green-700">{ok}</span> : null}
    </div>
  );
}

function AssignmentsSection({ detail, onChanged }: { detail: Detail; onChanged: () => void }) {
  const sites = useApi<{ items: SiteOpt[] }>('/api/sites?pageSize=200&isActive=true');
  const [siteId, setSiteId] = useState('');
  const posts = useApi<PostOpt[]>(siteId ? `/api/sites/${siteId}/posts` : null);
  const [postId, setPostId] = useState('');
  const [from, setFrom] = useState(today());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const open = detail.assignments.find((a) => !a.toDate || a.toDate >= today());
  const canAssign = detail.status === 'active';

  async function assign() {
    if (!siteId) return setErr('Chọn mục tiêu.');
    setBusy(true);
    setErr('');
    // Điều chuyển: kết thúc biên chế đang mở vào ngày trước ngày bắt đầu mới.
    if (open && (!open.toDate || open.toDate >= from)) {
      const endDay = addDays(from, -1);
      if (endDay < open.fromDate) {
        setBusy(false);
        return setErr('Ngày bắt đầu mới phải sau ngày bắt đầu của biên chế hiện tại.');
      }
      const e1 = await sendJson('PATCH', `/api/assignments/${open.id}`, { toDate: endDay });
      if (e1) {
        setBusy(false);
        return setErr(e1);
      }
    }
    const e2 = await sendJson('POST', `/api/employees/${detail.id}/assignments`, {
      siteId,
      postId: postId || undefined,
      fromDate: from,
    });
    setBusy(false);
    if (e2) return setErr(e2);
    setSiteId('');
    setPostId('');
    onChanged();
  }

  async function end(id: string) {
    const e1 = await sendJson('PATCH', `/api/assignments/${id}`, { toDate: today() });
    if (e1) return setErr(e1);
    onChanged();
  }

  return (
    <section>
      <ul className="mb-3 text-[14px]">
        {detail.assignments.map((a) => {
          const active = !a.toDate || a.toDate >= today();
          return (
            <li
              key={a.id}
              className="flex flex-wrap items-center gap-2 border-t border-[rgb(150_120_40/0.12)] py-2 first:border-0"
            >
              <span className="font-semibold">{a.site.name}</span>
              <span className="text-xs text-muted">
                {a.fromDate} → {a.toDate ?? 'nay'}
              </span>
              {active ? (
                <button type="button" className="btn ml-auto !px-2 !py-1" onClick={() => void end(a.id)}>
                  Kết thúc hôm nay
                </button>
              ) : null}
            </li>
          );
        })}
        {detail.assignments.length === 0 ? <li className="text-muted">Chưa được gán mục tiêu nào.</li> : null}
      </ul>
      {canAssign ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={open ? 'Chuyển sang mục tiêu' : 'Gán mục tiêu'}>
            <Select
              className="input"
              value={siteId}
              onChange={(e) => {
                setSiteId(e.target.value);
                setPostId('');
              }}
            >
              <option value="">— Chọn mục tiêu —</option>
              {(sites.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Vị trí gác (tùy chọn)">
            <Select
              className="input"
              value={postId}
              onChange={(e) => setPostId(e.target.value)}
              disabled={!siteId}
            >
              <option value="">— Không chỉ định —</option>
              {(posts.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Từ ngày">
            <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <div className="sm:col-span-3">
            <button
              type="button"
              className="btn btn-accent"
              disabled={busy || !siteId}
              onClick={() => void assign()}
            >
              {open ? 'Điều chuyển' : 'Gán mục tiêu'}
            </button>
            {open ? (
              <span className="ml-2 text-xs text-muted">
                Biên chế hiện tại sẽ kết thúc vào ngày trước ngày bắt đầu mới.
              </span>
            ) : null}
          </div>
          <FormError text={err} />
        </div>
      ) : (
        <p className="text-[14px] text-muted">Chỉ nhân sự đang làm mới được gán mục tiêu.</p>
      )}
    </section>
  );
}
