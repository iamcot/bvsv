'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { EmployeePicker, type EmployeeOption } from '../../../components/employee-picker';
import { parseQrToken } from '../../../components/field/qr-scanner';
import { Pill, StateNote } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';
import { useQuery, useReturnTo } from '../../../lib/return-to';

type Page<T> = { items: T[]; total: number };
type Dispatch = {
  id: string;
  employee: { id: string; fullName: string };
  fromSite: { name: string } | null;
  toSite: { name: string };
  workDate: string | null;
  status: 'draft' | 'active' | 'cancelled';
  canConfirm: boolean;
};
type Site = { id: string; name: string };
type Shift = { id: string; name: string; startTime: string; endTime: string; isActive: boolean };

const ST = {
  draft: ['Chờ xác nhận', 'p-warn'],
  active: ['Đang hiệu lực', 'p-ok'],
  cancelled: ['Đã hủy', 'p-idle'],
} as const;
const todayVN = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

/** Điều động đột xuất: điều một người (tìm tên hoặc mã thẻ) tới mục tiêu của mình; xác nhận/hủy lệnh liên quan. */
export default function FieldDispatch() {
  const { can } = useAuth();
  const allowed = can('dispatch.write');
  const list = useApi<Page<Dispatch>>(allowed ? '/api/dispatches?pageSize=50' : null);
  const sites = useApi<Page<Site>>('/api/sites?pageSize=200&isActive=true');
  const shifts = useApi<Shift[]>('/api/shift-templates');
  const [open, setOpen] = useState(false);
  const [emp, setEmp] = useState<EmployeeOption | null>(null);
  const [qr, setQr] = useState('');
  const [f, setF] = useState({ toSiteId: '', workDate: todayVN(), shiftTemplateId: '', reason: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // Mở từ trang trực ca/cảnh báo: điền sẵn mục tiêu, ngày, ca; tạo xong có nút quay lại.
  const query = useQuery();
  const returnTo = useReturnTo();
  const [created, setCreated] = useState(false);
  useEffect(() => {
    if (!query?.get('new') || !allowed) return;
    setOpen(true);
    setF((x) => ({
      ...x,
      toSiteId: query.get('site') ?? x.toSiteId,
      workDate: query.get('date') ?? x.workDate,
      shiftTemplateId: query.get('shift') ?? x.shiftTemplateId,
      reason: query.get('reason') ?? x.reason,
    }));
  }, [query]);

  async function create(e: FormEvent) {
    e.preventDefault();
    const token = qr.trim() ? parseQrToken(qr) : null;
    if (!emp && !token) return setErr('Chọn nhân viên hoặc nhập mã thẻ hợp lệ.');
    setBusy(true);
    const error = await sendJson('POST', '/api/dispatches', {
      ...(emp ? { employeeId: emp.id } : { qrToken: token }),
      toSiteId: f.toSiteId,
      workDate: f.workDate,
      shiftTemplateId: f.shiftTemplateId,
      reason: f.reason.trim(),
    });
    setBusy(false);
    if (error) return setErr(error);
    setErr('');
    setOpen(false);
    setEmp(null);
    setQr('');
    setF({ ...f, reason: '' });
    setCreated(true);
    list.reload();
  }
  async function act(id: string, what: 'confirm' | 'cancel') {
    const error = await sendJson('POST', `/api/dispatches/${id}/${what}`);
    if (error) setErr(error);
    list.reload();
  }

  if (!allowed)
    return (
      <div className="space-y-3">
        <h1 className="text-[17px] font-extrabold">Điều động</h1>
        <p className="text-[13px] text-muted">
          Tài khoản của bạn không có quyền điều động. Khi thiếu người, báo cán bộ nghiệp vụ hoặc hành chính
          chi nhánh.
        </p>
        {returnTo ? (
          <a className="text-[13px] underline" href={returnTo.href}>
            ← Quay lại {returnTo.label}
          </a>
        ) : null}
      </div>
    );

  return (
    <div className="space-y-3">
      {returnTo ? (
        <a className={created ? 'btn btn-accent w-full' : 'text-[13px] underline'} href={returnTo.href}>
          {created ? `Đã tạo lệnh · Quay lại ${returnTo.label}` : `← Quay lại ${returnTo.label}`}
        </a>
      ) : null}
      <div className="flex items-center">
        <h1 className="text-[17px] font-extrabold">Điều động</h1>
        {can('dispatch.write') ? (
          <button className="btn btn-accent ml-auto" onClick={() => setOpen((o) => !o)}>
            {open ? 'Đóng' : 'Điều người đến mục tiêu'}
          </button>
        ) : null}
      </div>
      {err ? (
        <p role="alert" className="rounded-md bg-red-100 px-3 py-2 text-[13px] text-red-800">
          {err}
        </p>
      ) : null}

      {open ? (
        <form onSubmit={create} className="glass space-y-2.5 p-3">
          <EmployeePicker value={emp} onChange={setEmp} />
          {!emp ? (
            <label className="block text-[13px]">
              Hoặc mã thẻ QR
              <input className="input mt-1" value={qr} onChange={(e) => setQr(e.target.value)} />
            </label>
          ) : null}
          <label className="block text-[13px]">
            Điều tới mục tiêu
            <Select
              className="input mt-1"
              required
              value={f.toSiteId}
              onChange={(e) => setF({ ...f, toSiteId: e.target.value })}
            >
              <option value="">Chọn…</option>
              {(sites.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[13px]">
              Ngày
              <input
                type="date"
                required
                className="input mt-1"
                value={f.workDate}
                onChange={(e) => setF({ ...f, workDate: e.target.value })}
              />
            </label>
            <label className="block text-[13px]">
              Ca
              <Select
                className="input mt-1"
                required
                value={f.shiftTemplateId}
                onChange={(e) => setF({ ...f, shiftTemplateId: e.target.value })}
              >
                <option value="">Chọn…</option>
                {(shifts.data ?? [])
                  .filter((s) => s.isActive)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.startTime}–{s.endTime})
                    </option>
                  ))}
              </Select>
            </label>
          </div>
          <label className="block text-[13px]">
            Lý do
            <input
              className="input mt-1"
              required
              maxLength={255}
              value={f.reason}
              onChange={(e) => setF({ ...f, reason: e.target.value })}
            />
          </label>
          <button className="btn btn-accent w-full !py-2.5" disabled={busy}>
            {busy ? 'Đang tạo…' : 'Tạo lệnh điều động'}
          </button>
        </form>
      ) : null}

      <StateNote loading={list.loading && !list.data} error={list.error} />
      <ul className="space-y-2">
        {(list.data?.items ?? []).map((d) => (
          <li key={d.id} className="glass space-y-1 p-3 text-[13px]">
            <div className="flex items-center gap-2">
              <b className="text-[14px]">{d.employee.fullName}</b>
              <span className="ml-auto">
                <Pill cls={ST[d.status][1]}>{ST[d.status][0]}</Pill>
              </span>
            </div>
            <div className="text-muted">
              {d.fromSite ? `${d.fromSite.name} → ` : 'Tới '}
              <b className="text-ink">{d.toSite.name}</b> · {d.workDate?.split('-').reverse().join('/')}
            </div>
            <div className="flex gap-2 pt-1">
              {d.canConfirm && d.status === 'draft' ? (
                <button className="btn btn-accent !py-1" onClick={() => void act(d.id, 'confirm')}>
                  Xác nhận
                </button>
              ) : null}
              {d.status !== 'cancelled' && can('dispatch.write') ? (
                <button className="btn !py-1" onClick={() => void act(d.id, 'cancel')}>
                  {d.status === 'draft' ? 'Từ chối' : 'Hủy'}
                </button>
              ) : null}
            </div>
          </li>
        ))}
        {list.data && list.data.items.length === 0 ? (
          <li className="text-[13px] text-muted">Chưa có lệnh điều động nào.</li>
        ) : null}
      </ul>
    </div>
  );
}
