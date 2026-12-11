'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { sendJson } from '../../lib/use-api';
import { dayLabel, dmy, shiftsInRange, swappable, type StaffData, type StaffMember } from '../../lib/staff';
import { Select } from '../select';
import { EmployeePicker, type EmployeeOption } from '../employee-picker';

const todayVN = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

function StaffSelect({
  staff,
  value,
  onChange,
  label,
  exclude,
}: {
  staff: StaffMember[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  exclude?: string;
}) {
  return (
    <label className="block text-[13px]">
      {label}
      <Select className="input mt-1" value={value} onChange={(e) => onChange(e.target.value)} required>
        <option value="">Chọn…</option>
        {staff
          .filter((m) => m.id !== exclude)
          .map((m) => (
            <option key={m.id} value={m.id}>
              {m.self ? `${m.fullName} (tôi)` : m.fullName}
            </option>
          ))}
      </Select>
    </label>
  );
}

function Result({ err, ok }: { err: string; ok: string }) {
  if (err)
    return (
      <p role="alert" className="rounded-md bg-red-100 px-3 py-2 text-[13px] text-red-800">
        {err}
      </p>
    );
  if (ok) return <p className="rounded-md bg-green-100 px-3 py-2 text-[13px] text-green-900">{ok}</p>;
  return null;
}

/**
 * Xin nghỉ phép thay cho nhân viên (hoặc cho chính mình): khoảng ngày + lý do. Duyệt xong, các ca trong khoảng thành
 * nghỉ có phép (P) và hệ thống mở yêu cầu bù người cho các ca đó.
 */
export function LeaveForm({
  data,
  initialEmployee,
  onDone,
}: {
  data: StaffData;
  initialEmployee?: string;
  onDone: () => void;
}) {
  const [emp, setEmp] = useState(initialEmployee ?? '');
  const [f, setF] = useState({ from: todayVN(), to: todayVN(), reason: '' });
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (initialEmployee) setEmp(initialEmployee);
  }, [initialEmployee]);
  const member = data.items.find((m) => m.id === emp);
  const affected = shiftsInRange(member, f.from, f.to);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const error = await sendJson('POST', '/api/requests', {
      employeeId: emp,
      type: 'leave',
      workDate: f.from,
      toDate: f.to || f.from,
      proposed: {},
      reason: f.reason.trim(),
    });
    setBusy(false);
    setErr(error ?? '');
    if (error) return;
    setOk(`Đã gửi đơn nghỉ của ${member?.fullName ?? 'nhân viên'}, chờ duyệt.`);
    setF({ ...f, reason: '' });
    onDone();
  }

  return (
    <form onSubmit={submit} className="glass space-y-2.5 p-3">
      <StaffSelect staff={data.items} value={emp} onChange={setEmp} label="Nhân viên xin nghỉ" />
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-[13px]">
          Từ ngày
          <input
            type="date"
            required
            min={data.today}
            className="input mt-1"
            value={f.from}
            onChange={(e) =>
              setF({ ...f, from: e.target.value, to: f.to < e.target.value ? e.target.value : f.to })
            }
          />
        </label>
        <label className="block text-[13px]">
          Đến ngày
          <input
            type="date"
            required
            min={f.from}
            className="input mt-1"
            value={f.to}
            onChange={(e) => setF({ ...f, to: e.target.value })}
          />
        </label>
      </div>
      {member ? (
        <p className="text-[12.5px] text-muted">
          {affected.length
            ? `Các ca sẽ thành nghỉ phép khi được duyệt: ${affected
                .map((s) => `${s.shift.name} ${dayLabel(s.workDate)}`)
                .join(', ')}.`
            : 'Trong khoảng này chưa thấy ca nào trong 2 tuần tới; ca xếp sau vẫn tự đánh dấu nghỉ phép.'}
        </p>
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
      <button className="btn btn-accent w-full !py-2.5" disabled={busy || !emp}>
        {busy ? 'Đang gửi…' : 'Gửi đơn xin nghỉ'}
      </button>
      <Result err={err} ok={ok} />
      <p className="text-xs text-muted">
        Nghỉ đột xuất trong ca hôm nay: bấm vào người đó ở trang Trực ca, chọn Báo nghỉ.
      </p>
    </form>
  );
}

/**
 * Đổi ca thay cho nhân viên: chọn ca của người đó, người trực thay, (tùy chọn) ca của người trực thay để đổi lại.
 * Duyệt xong lịch tự cập nhật và báo người trực thay / cán bộ phụ trách mục tiêu.
 */
export function SwapForm({
  data,
  initialEmployee,
  onDone,
}: {
  data: StaffData;
  initialEmployee?: string;
  onDone: () => void;
}) {
  const [emp, setEmp] = useState(initialEmployee ?? '');
  const [entryId, setEntryId] = useState('');
  const [toId, setToId] = useState('');
  const [other, setOther] = useState<EmployeeOption | null>(null);
  const [back, setBack] = useState(false);
  const [backId, setBackId] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (initialEmployee) setEmp(initialEmployee);
  }, [initialEmployee]);
  const member = data.items.find((m) => m.id === emp);
  const mine = useMemo(
    () => (member?.shifts ?? []).filter((s) => swappable(s, data.today)),
    [member, data.today],
  );
  const entry = mine.find((s) => s.id === entryId);
  const replacementId = toId === '__other' ? (other?.id ?? '') : toId;
  const replacement = data.items.find((m) => m.id === replacementId);
  const theirs = (replacement?.shifts ?? []).filter((s) => swappable(s, data.today) && s.id !== entryId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!entry) return setErr('Chọn ca cần đổi.');
    if (!replacementId) return setErr('Chọn người trực thay.');
    setBusy(true);
    const error = await sendJson('POST', '/api/requests', {
      employeeId: emp,
      type: 'swap',
      workDate: entry.workDate,
      rosterEntryId: entry.id,
      proposed: { toEmployeeId: replacementId, ...(back && backId ? { backRosterEntryId: backId } : {}) },
      reason: reason.trim(),
    });
    setBusy(false);
    setErr(error ?? '');
    if (error) return;
    setOk('Đã gửi đơn đổi ca, chờ duyệt.');
    setEntryId('');
    setBackId('');
    setReason('');
    onDone();
  }

  return (
    <form onSubmit={submit} className="glass space-y-2.5 p-3">
      <StaffSelect
        staff={data.items}
        value={emp}
        onChange={(v) => {
          setEmp(v);
          setEntryId('');
        }}
        label="Nhân viên cần đổi ca"
      />
      {member ? (
        <label className="block text-[13px]">
          Ca cần đổi
          <Select
            className="input mt-1"
            value={entryId}
            onChange={(e) => setEntryId(e.target.value)}
            required
          >
            <option value="">{mine.length ? 'Chọn ca…' : 'Không có ca nào trong 2 tuần tới'}</option>
            {mine.map((s) => (
              <option key={s.id} value={s.id}>
                {`${dayLabel(s.workDate)} · ${s.shift.name} ${s.shift.startTime}–${s.shift.endTime} · ${s.siteName}`}
              </option>
            ))}
          </Select>
        </label>
      ) : null}
      <label className="block text-[13px]">
        Người trực thay
        <Select
          className="input mt-1"
          value={toId}
          onChange={(e) => {
            setToId(e.target.value);
            setBackId('');
          }}
          required
        >
          <option value="">Chọn…</option>
          {data.items
            .filter((m) => m.id !== emp)
            .map((m) => {
              const busyThen = entry
                ? m.shifts.some(
                    (s) =>
                      s.status === 'planned' &&
                      s.workDate === entry.workDate &&
                      s.shift.id === entry.shift.id,
                  )
                : false;
              return (
                <option key={m.id} value={m.id} disabled={busyThen}>
                  {`${m.self ? `${m.fullName} (tôi)` : m.fullName}${busyThen ? ' · đã có ca này' : ''}`}
                </option>
              );
            })}
          <option value="__other">Người khác (tìm theo tên)…</option>
        </Select>
      </label>
      {toId === '__other' ? (
        <EmployeePicker value={other} onChange={setOther} label="Tìm người trực thay" />
      ) : null}
      {replacement ? (
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={back} onChange={(e) => setBack(e.target.checked)} />
          Đổi lại: {member?.fullName ?? 'nhân viên'} trực bù một ca của {replacement.fullName}
        </label>
      ) : null}
      {back && replacement ? (
        <Select className="input" value={backId} onChange={(e) => setBackId(e.target.value)} required>
          <option value="">
            {theirs.length ? 'Chọn ca đổi lại…' : 'Người này không có ca nào trong 2 tuần tới'}
          </option>
          {theirs.map((s) => (
            <option key={s.id} value={s.id}>
              {`${dayLabel(s.workDate)} · ${s.shift.name} · ${s.siteName}`}
            </option>
          ))}
        </Select>
      ) : null}
      <label className="block text-[13px]">
        Lý do
        <textarea
          className="input mt-1"
          required
          minLength={5}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <button className="btn btn-accent w-full !py-2.5" disabled={busy || !emp}>
        {busy ? 'Đang gửi…' : 'Gửi đơn đổi ca'}
      </button>
      <Result err={err} ok={ok} />
      {entry ? (
        <p className="text-xs text-muted">
          Ca {entry.shift.name} ngày {dmy(entry.workDate)} tại {entry.siteName}. Ca hôm nay cần đổi gấp: dùng
          Đổi ca ở trang Trực ca.
        </p>
      ) : null}
    </form>
  );
}
