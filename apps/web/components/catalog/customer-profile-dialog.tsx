'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../../lib/auth';
import { sendJson } from '../../lib/use-api';
import { Field, FormActions, FormError, Modal } from '../form';
import { ReminderPanel } from '../reminders/reminder-panel';

type Profile = {
  contactName: string | null;
  birthdayOf: string | null;
  birthDay: number | null;
  birthMonth: number | null;
  birthYear: number | null;
  note: string | null;
  leadDays: number;
  leadHours: number;
};

const toNum = (v: string): number | null => (v.trim() === '' ? null : Number(v));

/** Hồ sơ khách hàng: ngày sinh (người đại diện) + nhắc sinh nhật tự sinh, và các việc nhắc khác của khách. */
export function CustomerProfileDialog({
  customer,
  canWrite,
  onClose,
}: {
  customer: { id: string; name: string };
  canWrite: boolean;
  onClose: () => void;
}) {
  const [p, setP] = useState<Profile | null>(null);
  const [of, setOf] = useState('');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [leadDays, setLeadDays] = useState(1);
  const [leadHours, setLeadHours] = useState(0);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [rev, setRev] = useState(0);

  useEffect(() => {
    void (async () => {
      const res = await apiFetch(`/api/customers/${customer.id}/profile`);
      if (!res.ok) return setErr('Không tải được hồ sơ');
      const j = (await res.json()) as Profile;
      setP(j);
      setOf(j.birthdayOf ?? '');
      setDay(j.birthDay?.toString() ?? '');
      setMonth(j.birthMonth?.toString() ?? '');
      setYear(j.birthYear?.toString() ?? '');
      setLeadDays(j.leadDays);
      setLeadHours(j.leadHours);
      setNote(j.note ?? '');
    })();
  }, [customer.id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setSaved(false);
    const error = await sendJson('PUT', `/api/customers/${customer.id}/profile`, {
      birthdayOf: of.trim() || null,
      birthDay: toNum(day),
      birthMonth: toNum(month),
      birthYear: toNum(year),
      note: note.trim() || null,
      leadDays,
      leadHours,
    });
    setBusy(false);
    if (error) return setErr(error);
    setSaved(true);
    setRev((n) => n + 1);
  }

  return (
    <Modal title={`Hồ sơ: ${customer.name}`} onClose={onClose} wide>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3">
        <h3 className="text-base font-semibold sm:col-span-3">Ngày sinh</h3>
        <Field
          label="Của ai"
          hint={p?.contactName ? `Để trống = người liên hệ (${p.contactName})` : 'Vd. Giám đốc Nguyễn Văn A'}
          full
        >
          <input
            className="input w-full"
            value={of}
            maxLength={191}
            onChange={(e) => setOf(e.target.value)}
          />
        </Field>
        <Field label="Ngày">
          <input
            type="number"
            min={1}
            max={31}
            className="input w-full"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </Field>
        <Field label="Tháng">
          <input
            type="number"
            min={1}
            max={12}
            className="input w-full"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </Field>
        <Field label="Năm (nếu biết)">
          <input
            type="number"
            min={1900}
            max={2100}
            className="input w-full"
            value={year}
            onChange={(e) => setYear(e.target.value)}
          />
        </Field>
        <Field label="Nhắc trước (ngày)">
          <input
            type="number"
            min={0}
            max={365}
            className="input w-full"
            value={leadDays}
            onChange={(e) => setLeadDays(Math.max(0, Number(e.target.value) || 0))}
          />
        </Field>
        <Field label="Nhắc trước (giờ)">
          <input
            type="number"
            min={0}
            max={23}
            className="input w-full"
            value={leadHours}
            onChange={(e) => setLeadHours(Math.max(0, Number(e.target.value) || 0))}
          />
        </Field>
        <Field label="Ghi chú hồ sơ" full>
          <input
            className="input w-full"
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        <p className="text-[13px] text-muted sm:col-span-3">
          Có ngày sinh thì hệ thống tự nhắc mỗi năm lúc 08:00 (giờ Việt Nam) trừ đi số ngày, giờ nhắc trước,
          gửi tới admin và những người cấu hình nhận nhắc việc. Xóa trống ngày và tháng để bỏ nhắc sinh nhật.
        </p>
        <FormError text={err} />
        {saved ? <p className="text-[14px] sm:col-span-3">Đã lưu hồ sơ.</p> : null}
        {canWrite ? <FormActions busy={busy} onCancel={onClose} /> : null}
      </form>
      <h3 className="mb-2 mt-6 text-base font-semibold">Việc nhắc của khách hàng</h3>
      <ReminderPanel key={rev} customer={customer} canWrite={canWrite} />
    </Modal>
  );
}
