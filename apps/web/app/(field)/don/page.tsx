'use client';

import { useState, type FormEvent } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { EmployeePicker, type EmployeeOption } from '../../../components/employee-picker';
import { Pill, StateNote } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';
import { vnLocalToIso } from '../../../lib/vn-time';

type Req = {
  id: string;
  code: string;
  employee: { fullName: string };
  workDate: string;
  type: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  awaitingRole: string | null;
};
const TYPE: Record<string, string> = {
  forgot_in: 'Quên chấm vào',
  forgot_out: 'Quên chấm ra',
  other: 'Khác',
};
const ST = {
  pending: ['Chờ duyệt', 'p-warn'],
  approved: ['Đã duyệt', 'p-ok'],
  rejected: ['Từ chối', 'p-bad'],
  cancelled: ['Đã hủy', 'p-idle'],
} as const;
const vnIso = (local: string) => vnLocalToIso(local) ?? local;
const todayVN = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

/** Đơn giải trình của tôi: lập đơn quên chấm vào/ra (hạn lập theo cấu hình), xem trạng thái duyệt. */
export default function FieldRequests() {
  const { can } = useAuth();
  const list = useApi<{ items: Req[] }>('/api/requests?view=mine&pageSize=50');
  const [open, setOpen] = useState(false);
  const [emp, setEmp] = useState<EmployeeOption | null>(null);
  const [f, setF] = useState({ type: 'forgot_in', workDate: todayVN(), inAt: '', outAt: '', reason: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!emp) return setErr('Chọn nhân viên.');
    const proposed: Record<string, string> = {};
    if (f.inAt) proposed.inAt = vnIso(f.inAt);
    if (f.outAt) proposed.outAt = vnIso(f.outAt);
    setBusy(true);
    const error = await sendJson('POST', '/api/requests', {
      employeeId: emp.id,
      workDate: f.workDate,
      type: f.type,
      proposed,
      reason: f.reason.trim(),
    });
    setBusy(false);
    if (error) return setErr(error);
    setErr('');
    setOpen(false);
    setEmp(null);
    setF({ ...f, inAt: '', outAt: '', reason: '' });
    list.reload();
  }
  async function cancel(id: string) {
    const error = await sendJson('POST', `/api/requests/${id}/cancel`);
    if (error) setErr(error);
    list.reload();
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center">
        <h1 className="text-[17px] font-extrabold">Đơn giải trình</h1>
        {can('requests.write') ? (
          <button className="btn btn-accent ml-auto" onClick={() => setOpen((o) => !o)}>
            {open ? 'Đóng' : 'Lập đơn'}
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
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[13px]">
              Loại
              <Select
                className="input mt-1"
                value={f.type}
                onChange={(e) => setF({ ...f, type: e.target.value })}
              >
                {Object.entries(TYPE).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block text-[13px]">
              Ngày công
              <input
                type="date"
                required
                className="input mt-1"
                value={f.workDate}
                onChange={(e) => setF({ ...f, workDate: e.target.value })}
              />
            </label>
          </div>
          {f.type !== 'forgot_out' ? (
            <label className="block text-[13px]">
              Giờ vào đề nghị
              <input
                type="datetime-local"
                className="input mt-1"
                required={f.type === 'forgot_in'}
                value={f.inAt}
                onChange={(e) => setF({ ...f, inAt: e.target.value })}
              />
            </label>
          ) : null}
          {f.type !== 'forgot_in' ? (
            <label className="block text-[13px]">
              Giờ ra đề nghị
              <input
                type="datetime-local"
                className="input mt-1"
                required={f.type === 'forgot_out'}
                value={f.outAt}
                onChange={(e) => setF({ ...f, outAt: e.target.value })}
              />
            </label>
          ) : null}
          <label className="block text-[13px]">
            Lý do
            <textarea
              className="input mt-1"
              required
              minLength={5}
              maxLength={500}
              value={f.reason}
              onChange={(e) => setF({ ...f, reason: e.target.value })}
            />
          </label>
          <button className="btn btn-accent w-full !py-2.5" disabled={busy}>
            {busy ? 'Đang gửi…' : 'Gửi đơn'}
          </button>
          <p className="text-xs text-muted">
            Chấm nhầm người hoặc điều động đột xuất bổ sung: lập trên trang quản trị.
          </p>
        </form>
      ) : null}
      <StateNote loading={list.loading && !list.data} error={list.error} />
      <ul className="space-y-2">
        {(list.data?.items ?? []).map((r) => (
          <li key={r.id} className="glass space-y-1 p-3 text-[13px]">
            <div className="flex items-center gap-2">
              <b>{r.code}</b>
              <span className="text-muted">{TYPE[r.type] ?? r.type}</span>
              <span className="ml-auto">
                <Pill cls={ST[r.status][1]}>{ST[r.status][0]}</Pill>
              </span>
            </div>
            <div>
              {r.employee.fullName} · {r.workDate.split('-').reverse().join('/')}
            </div>
            <div className="text-muted">{r.reason}</div>
            {r.status === 'pending' ? (
              <button className="btn !py-1" onClick={() => void cancel(r.id)}>
                Hủy đơn
              </button>
            ) : null}
          </li>
        ))}
        {list.data && list.data.items.length === 0 ? (
          <li className="text-[13px] text-muted">Bạn chưa lập đơn nào.</li>
        ) : null}
      </ul>
    </div>
  );
}
