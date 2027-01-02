'use client';

import { DOSSIER_ITEMS, DOSSIER_KEYS, type Dossier, type DossierKey } from '@bvsv/shared';
import { Collapse, Descriptions } from 'antd';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { apiFetch, apiUpload } from '../../lib/auth';
import { downscale } from '../../lib/punch';
import { readError, sendJson, useApi } from '../../lib/use-api';
import { useAuth } from '../auth-provider';
import { EmployeePicker, type EmployeeOption } from '../employee-picker';
import { BranchSelect, Field, FormActions, FormError, Modal } from '../form';
import { Select } from '../select';
import { SitePicker } from '../site-picker';

type Kind = 'official' | 'probation' | 'seasonal';
type Status = 'active' | 'suspended' | 'resigned' | 'abandoned' | 'standby' | 'pending' | 'rejected';
type Division = 'guard' | 'office';
const DIVISION: Record<Division, string> = { guard: 'Bảo vệ', office: 'Hành chính văn phòng' };
const KIND: Record<Kind, string> = { official: 'Chính thức', probation: 'Thử việc', seasonal: 'Thời vụ' };
const STATUS: Record<Status, string> = {
  active: 'Đang làm',
  suspended: 'Tạm ngưng',
  resigned: 'Đã nghỉ',
  abandoned: 'Nghỉ ngang',
  standby: 'Dự phòng',
  pending: 'Chờ duyệt',
  rejected: 'Không duyệt',
};
/** Chờ duyệt / không duyệt chỉ đổi qua màn Tiếp nhận. */
const INTAKE: Status[] = ['pending', 'rejected'];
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
    division: 'guard' as Division,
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
      division: f.division,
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
        <Field label="Khối">
          <Select className="input" value={f.division} onChange={set('division')}>
            {Object.entries(DIVISION).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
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
  division: Division;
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
  gender: string | null;
  hometown: string | null;
  previousAddress: string | null;
  relativePhone: string | null;
  company: string | null;
  staffNo: string | null;
  officer: { id: string; fullName: string } | null;
  socialInsuranceNo: string | null;
  socialInsuranceFrom: string | null;
  insuranceNote: string | null;
  dossier: Dossier | null;
  hasPhoto: boolean;
  assignments: {
    id: string;
    site: { id: string; code: string; name: string };
    postId: string | null;
    fromDate: string;
    toDate: string | null;
  }[];
};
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
  const [f, setF] = useState<EditState>(EDIT_EMPTY);
  // Giá trị lúc mở: chỉ gửi ô đã đổi, để không ghi đè số đang được che và không đụng trạng thái hồ sơ.
  const [initial, setInitial] = useState<EditState | null>(null);
  const [officer, setOfficer] = useState<EmployeeOption | null>(null);
  const shifts =
    useApi<
      { id: string; code: string; name: string; startTime: string; endTime: string; isActive: boolean }[]
    >('/api/shift-templates');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const setP = (k: TextKey) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  const loaded = useRef(false);

  async function load() {
    try {
      const res = await apiFetch(`/api/employees/${employeeId}`);
      if (!res.ok) return setLoadErr(await readError(res));
      const e = (await res.json()) as Detail;
      setD(e);
      // Chỉ nạp biểu mẫu lần đầu, để không mất chữ đang gõ khi ảnh hoặc biên chế đổi.
      if (!loaded.current) {
        loaded.current = true;
        const start = toState(e);
        setF(start);
        setInitial(start);
        setOfficer(e.officer);
      }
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
    const patch = initial ? changedFields(initial, f) : {};
    if (Object.keys(patch).length === 0) return onSaved();
    setBusy(true);
    const error = await sendJson('PATCH', `/api/employees/${employeeId}`, patch);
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
              <Field label="Khối">
                <Select
                  className="input"
                  value={f.division}
                  onChange={(e) => setF((x) => ({ ...x, division: e.target.value as Division }))}
                >
                  {Object.entries(DIVISION).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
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
                  disabled={INTAKE.includes(d.status)}
                  value={f.status}
                  onChange={(e) => setF((x) => ({ ...x, status: e.target.value as Status }))}
                >
                  {Object.entries(STATUS)
                    .filter(([k]) => INTAKE.includes(d.status) || !INTAKE.includes(k as Status))
                    .map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                </Select>
              </Field>
              <Field label="Công ty (pháp nhân)" hint="vd. Sao Vàng FB">
                <input className="input" value={f.company} maxLength={100} onChange={setP('company')} />
              </Field>
              <Field label="Mã số nhân viên" hint="Mã riêng của công ty, khác số CCCD">
                <input
                  className="input"
                  value={f.staffNo}
                  maxLength={32}
                  disabled={!sens && f.staffNo.includes('•')}
                  onChange={setP('staffNo')}
                />
              </Field>
              <div className="sm:col-span-2">
                <EmployeePicker
                  label="Cán bộ nghiệp vụ phụ trách"
                  value={officer}
                  onChange={(o) => {
                    setOfficer(o);
                    setF((x) => ({ ...x, officerId: o?.id ?? '' }));
                  }}
                />
              </div>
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
                <Field label="Họ tên" full>
                  <input
                    className="input"
                    value={f.fullName}
                    maxLength={191}
                    required
                    onChange={setP('fullName')}
                  />
                </Field>
                <Field label="Giới tính">
                  <Select className="input" value={f.gender} onChange={setP('gender')}>
                    <option value="">—</option>
                    <option value="Nam">Nam</option>
                    <option value="Nữ">Nữ</option>
                  </Select>
                </Field>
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
                <Field label="Điện thoại người thân" hint="Số, có thể kèm tên">
                  <input
                    className="input"
                    value={f.relativePhone}
                    maxLength={100}
                    onChange={setP('relativePhone')}
                  />
                </Field>
                <Field label="Quê quán">
                  <input className="input" value={f.hometown} maxLength={255} onChange={setP('hometown')} />
                </Field>
                {sens ? (
                  <>
                    <Field label="Địa chỉ thường trú (mới)" full>
                      <input
                        className="input"
                        value={f.permanentAddress}
                        maxLength={255}
                        onChange={setP('permanentAddress')}
                      />
                    </Field>
                    <Field label="Địa chỉ thường trú cũ" full>
                      <input
                        className="input"
                        value={f.previousAddress}
                        maxLength={255}
                        onChange={setP('previousAddress')}
                      />
                    </Field>
                  </>
                ) : null}
              </div>
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-base font-semibold">Bảo hiểm xã hội</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {sens ? (
                <Field label="Số sổ BHXH">
                  <input
                    className="input"
                    value={f.socialInsuranceNo}
                    maxLength={32}
                    onChange={setP('socialInsuranceNo')}
                  />
                </Field>
              ) : null}
              <Field label="Tháng tham gia">
                <input
                  type="month"
                  className="input"
                  value={f.socialInsuranceFrom}
                  onChange={setP('socialInsuranceFrom')}
                />
              </Field>
              <Field label="Tình trạng BH / tiền chứng chỉ" full>
                <input
                  className="input"
                  value={f.insuranceNote}
                  maxLength={500}
                  onChange={setP('insuranceNote')}
                />
              </Field>
            </div>
          </section>

          <DossierSection value={f.dossier} onChange={(dossier) => setF((x) => ({ ...x, dossier }))} />

          <CertificatesSection employeeId={employeeId} />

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
      {d && can('payroll.read') ? (
        <BankSection employeeId={employeeId} canWrite={can('payroll.write')} />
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

const TEXT_KEYS = [
  'fullName',
  'gender',
  'hometown',
  'phone',
  'relativePhone',
  'dob',
  'education',
  'cccdIssuedAt',
  'cccdIssuedPlace',
  'permanentAddress',
  'previousAddress',
  'title',
  'company',
  'staffNo',
  'officerId',
  'socialInsuranceNo',
  'socialInsuranceFrom',
  'insuranceNote',
  'preferredShiftId',
] as const;
type TextKey = (typeof TEXT_KEYS)[number];
type EditState = Record<TextKey, string> & {
  kind: Kind;
  division: Division;
  status: Status;
  orgUnitId: string;
  shiftRule: 'any' | 'prefer' | 'only';
  dossier: Dossier;
};

const EDIT_EMPTY: EditState = {
  ...(Object.fromEntries(TEXT_KEYS.map((k) => [k, ''])) as Record<TextKey, string>),
  kind: 'official',
  division: 'guard',
  status: 'active',
  orgUnitId: '',
  shiftRule: 'any',
  dossier: { items: {} },
};

function toState(e: Detail): EditState {
  const text = Object.fromEntries(
    TEXT_KEYS.map((k) => [k, k === 'officerId' ? (e.officer?.id ?? '') : (e[k] ?? '')]),
  ) as Record<TextKey, string>;
  return {
    ...text,
    kind: e.kind,
    division: e.division,
    status: e.status,
    orgUnitId: e.orgUnit.id,
    shiftRule: e.shiftRule ?? 'any',
    dossier: e.dossier ?? { items: {} },
  };
}

/** Chỉ các ô khác lúc mở; ô chữ để trống gửi null (xóa). */
function changedFields(from: EditState, to: EditState): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of TEXT_KEYS) {
    const v = to[k].trim();
    if (v !== from[k].trim()) out[k] = v || (k === 'fullName' ? from[k] : null);
  }
  for (const k of ['kind', 'division', 'status', 'orgUnitId', 'shiftRule'] as const)
    if (to[k] !== from[k]) out[k] = to[k];
  if (to.shiftRule === 'any') delete out.preferredShiftId;
  if (JSON.stringify(to.dossier) !== JSON.stringify(from.dossier)) out.dossier = to.dossier;
  return out;
}

/** Tình trạng giấy tờ: đã có / ngày / ghi chú cho từng loại. */
function DossierSection({ value, onChange }: { value: Dossier; onChange: (v: Dossier) => void }) {
  const set = (k: DossierKey, patch: { done?: boolean; date?: string | null; note?: string | null }) =>
    onChange({
      ...value,
      items: { ...value.items, [k]: { done: false, ...value.items[k], ...patch } },
    });
  return (
    <section>
      <h3 className="mb-2 text-base font-semibold">Giấy tờ hồ sơ</h3>
      <Field label="Ghi chú bộ hồ sơ" hint="vd. G (QĐ xuất ngũ)">
        <input
          className="input"
          value={value.summary ?? ''}
          maxLength={150}
          onChange={(e) => onChange({ ...value, summary: e.target.value || null })}
        />
      </Field>
      <ul className="mt-2">
        {DOSSIER_KEYS.map((k) => {
          const item = value.items[k];
          return (
            <li
              key={k}
              className="grid items-center gap-2 border-t border-[var(--c-split)] py-2 sm:grid-cols-[1.4fr_1fr_1.4fr]"
            >
              <label className="flex items-center gap-2 text-[14px]">
                <input
                  type="checkbox"
                  checked={item?.done ?? false}
                  onChange={(e) => set(k, { done: e.target.checked })}
                />
                {DOSSIER_ITEMS[k]}
              </label>
              <input
                type="date"
                className="input"
                aria-label={`Ngày của ${DOSSIER_ITEMS[k]}`}
                value={item?.date ?? ''}
                onChange={(e) => set(k, { date: e.target.value || null })}
              />
              <input
                className="input"
                aria-label={`Ghi chú ${DOSSIER_ITEMS[k]}`}
                placeholder="Ghi chú"
                maxLength={150}
                value={item?.note ?? ''}
                onChange={(e) => set(k, { note: e.target.value || null })}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type CertRow = {
  id: string;
  typeName: string;
  number: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  issuer: string | null;
};

/** CCNV, PCCC, CCHT…: xem tại chỗ, thêm và sửa ở trang Chứng chỉ. */
function CertificatesSection({ employeeId }: { employeeId: string }) {
  const res = useApi<{ items: CertRow[] }>(`/api/certificates?pageSize=50&employeeId=${employeeId}`);
  const items = res.data?.items ?? [];
  return (
    <section>
      <h3 className="mb-2 text-base font-semibold">Chứng chỉ và công cụ hỗ trợ</h3>
      <ul className="text-[14px]">
        {items.map((c) => (
          <li key={c.id} className="border-t border-[var(--c-split)] py-2 first:border-0">
            <span className="font-semibold">{c.typeName}</span>
            <span className="text-muted">
              {c.number ? ` · số ${c.number}` : ''}
              {c.issuedOn ? ` · cấp ${c.issuedOn}` : ''}
              {c.expiresOn ? ` · hết hạn ${c.expiresOn}` : ''}
              {c.issuer ? ` · ${c.issuer}` : ''}
            </span>
          </li>
        ))}
        {!res.loading && items.length === 0 ? <li className="text-muted">Chưa có chứng chỉ.</li> : null}
      </ul>
      <Link className="text-[13px] underline" href="/quan-tri/chung-chi" target="_blank">
        Thêm hoặc sửa ở trang Chứng chỉ
      </Link>
    </section>
  );
}

type PayProfile = { bankName: string | null; accountLast4: string | null; hasAccount: boolean };

/** Tài khoản nhận lương, lưu riêng vì theo quyền bảng lương. */
function BankSection({ employeeId, canWrite }: { employeeId: string; canWrite: boolean }) {
  const res = useApi<PayProfile>(`/api/employee-pay-profile/${employeeId}`);
  const [bank, setBank] = useState<string | null>(null);
  const [account, setAccount] = useState('');
  const [msg, setMsg] = useState({ ok: '', err: '' });
  const [busy, setBusy] = useState(false);
  const bankName = bank ?? res.data?.bankName ?? '';

  async function save() {
    setBusy(true);
    const error = await sendJson('PUT', `/api/employee-pay-profile/${employeeId}`, {
      bankName: bankName.trim() || null,
      ...(account.trim() ? { account: account.trim() } : {}),
    });
    setBusy(false);
    setMsg(error ? { ok: '', err: error } : { ok: 'Đã lưu tài khoản ngân hàng', err: '' });
  }

  return (
    <section className="mt-5 border-t border-[var(--c-split)] pt-4">
      <h3 className="mb-2 text-base font-semibold">Tài khoản ngân hàng</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Ngân hàng">
          <input
            className="input"
            value={bankName}
            maxLength={100}
            disabled={!canWrite}
            onChange={(e) => setBank(e.target.value)}
          />
        </Field>
        <Field
          label="Số tài khoản"
          hint={res.data?.hasAccount ? `Đang lưu ••••${res.data.accountLast4}; để trống = giữ nguyên` : ''}
        >
          <input
            className="input"
            inputMode="numeric"
            value={account}
            maxLength={30}
            disabled={!canWrite}
            onChange={(e) => setAccount(e.target.value)}
          />
        </Field>
      </div>
      {canWrite ? (
        <button type="button" className="btn mt-2" disabled={busy || !res.data} onClick={() => void save()}>
          Lưu tài khoản
        </button>
      ) : null}
      {msg.ok ? <span className="ml-2 text-[13px] text-green-700">{msg.ok}</span> : null}
      <FormError text={msg.err} />
    </section>
  );
}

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
  const [pct, setPct] = useState<number | null>(null);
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
      setPct(0);
      const res = await apiUpload(`/api/employees/${employeeId}/photo`, img, {
        headers: { 'content-type': 'image/jpeg' },
        onProgress: setPct,
      });
      setErr(res.ok ? '' : await readError(res));
      if (res.ok) {
        setOk('Đã lưu ảnh mới');
        setTick((t) => t + 1);
        onChanged();
      }
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : 'Không kết nối được máy chủ.');
    } finally {
      setPct(null);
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
        {busy ? (pct !== null && pct < 1 ? `Đang tải ${Math.round(pct * 100)}%` : 'Đang xử lý…') : hasPhoto ? 'Đổi ảnh' : 'Tải ảnh'}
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
            <SitePicker
              value={siteId}
              onChange={(id) => {
                setSiteId(id);
                setPostId('');
              }}
            />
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
