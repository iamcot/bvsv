'use client';

import { useState, type FormEvent } from 'react';
import { REMINDER_SUBJECT_LABEL } from '@bvsv/shared';
import { sendJson, useApi } from '../../lib/use-api';
import { Field, FormActions, FormError, Modal } from '../form';

export type ReminderRow = {
  id: string;
  subjectType: string | null;
  subjectId: string | null;
  subjectLabel: string | null;
  subjectName: string | null;
  kind: string;
  kindLabel: string;
  title: string;
  note: string | null;
  eventDate: string;
  eventTime: string;
  repeat: 'none' | 'yearly';
  leadDays: number;
  leadHours: number;
  leadText: string;
  notifyDefaults: boolean;
  recipientIds: string[];
  isActive: boolean;
  nextOccurrence: string | null;
  lastSentFor: string | null;
};
type UserOpt = { id: string; username: string; fullName: string; isAdmin: boolean };

/** Tạo/sửa một việc nhắc: nội dung, ngày + giờ, nhắc trước bao nhiêu ngày/giờ, lặp hằng năm, người nhận riêng. `subject` cố định đối tượng (vd. khách hàng đang xem). */
export function ReminderForm({
  reminder,
  subject,
  onClose,
  onSaved,
}: {
  reminder?: ReminderRow;
  subject?: { type: 'customer'; id: string; name: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const users = useApi<UserOpt[]>('/api/reminder-recipients');
  const [title, setTitle] = useState(reminder?.title ?? '');
  const [note, setNote] = useState(reminder?.note ?? '');
  const [eventDate, setEventDate] = useState(reminder?.eventDate ?? '');
  const [eventTime, setEventTime] = useState(reminder?.eventTime ?? '08:00');
  const [repeat, setRepeat] = useState<'none' | 'yearly'>(reminder?.repeat ?? 'none');
  const [leadDays, setLeadDays] = useState(reminder?.leadDays ?? 1);
  const [leadHours, setLeadHours] = useState(reminder?.leadHours ?? 0);
  const [notifyDefaults, setNotifyDefaults] = useState(reminder?.notifyDefaults ?? true);
  const [recipientIds, setRecipientIds] = useState<string[]>(reminder?.recipientIds ?? []);
  const [isActive, setIsActive] = useState(reminder?.isActive ?? true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const subj =
    subject ??
    (reminder?.subjectType === 'customer' && reminder.subjectId
      ? { type: 'customer' as const, id: reminder.subjectId, name: reminder.subjectName ?? '' }
      : null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const body = {
      subjectType: subj?.type ?? null,
      subjectId: subj?.id ?? null,
      title,
      note: note.trim() || null,
      eventDate,
      eventTime,
      repeat,
      leadDays,
      leadHours,
      notifyDefaults,
      recipientIds,
      isActive,
    };
    const error = reminder
      ? await sendJson('PUT', `/api/reminders/${reminder.id}`, body)
      : await sendJson('POST', '/api/reminders', body);
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
    onClose();
  }

  const toggle = (id: string) =>
    setRecipientIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const num = (v: string, max: number) => Math.max(0, Math.min(max, Number(v) || 0));

  return (
    <Modal title={reminder ? 'Sửa việc nhắc' : 'Thêm việc nhắc'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        {subj ? (
          <p className="text-[14px] sm:col-span-2">
            {REMINDER_SUBJECT_LABEL[subj.type]}: <b>{subj.name}</b>
          </p>
        ) : null}
        <Field label="Nội dung nhắc" full>
          <input
            className="input w-full"
            value={title}
            maxLength={191}
            required
            placeholder="Vd. Gửi quà tết, gọi hỏi thăm, gia hạn hợp đồng"
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label="Ngày xảy ra">
          <input
            type="date"
            className="input w-full"
            value={eventDate}
            required
            onChange={(e) => setEventDate(e.target.value)}
          />
        </Field>
        <Field label="Giờ (giờ Việt Nam)">
          <input
            type="time"
            className="input w-full"
            value={eventTime}
            required
            onChange={(e) => setEventTime(e.target.value)}
          />
        </Field>
        <Field label="Nhắc trước (ngày)">
          <input
            type="number"
            min={0}
            max={365}
            className="input w-full"
            value={leadDays}
            onChange={(e) => setLeadDays(num(e.target.value, 365))}
          />
        </Field>
        <Field label="Nhắc trước (giờ)" hint="Cộng với số ngày. Cả hai bằng 0 = nhắc đúng giờ xảy ra.">
          <input
            type="number"
            min={0}
            max={23}
            className="input w-full"
            value={leadHours}
            onChange={(e) => setLeadHours(num(e.target.value, 23))}
          />
        </Field>
        <Field label="Lặp lại" full>
          <select
            className="input w-full"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value as 'none' | 'yearly')}
          >
            <option value="none">Một lần</option>
            <option value="yearly">Hằng năm (cùng ngày, tháng)</option>
          </select>
        </Field>
        <Field label="Ghi chú" full>
          <input
            className="input w-full"
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        <div className="space-y-2 sm:col-span-2">
          <label className="flex items-center gap-2 text-[14px]">
            <input
              type="checkbox"
              checked={notifyDefaults}
              onChange={(e) => setNotifyDefaults(e.target.checked)}
            />
            Gửi cho admin và những người đã cấu hình nhận nhắc việc chung
          </label>
          <div className="text-[14px] font-semibold">Người nhận thêm cho việc này</div>
          <div className="max-h-48 space-y-1 overflow-auto rounded border border-slate-200 p-2">
            {(users.data ?? []).map((u) => (
              <label key={u.id} className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" checked={recipientIds.includes(u.id)} onChange={() => toggle(u.id)} />
                {u.fullName} <span className="text-muted">({u.username})</span>
              </label>
            ))}
            {users.loading ? <span className="text-muted">Đang tải…</span> : null}
          </div>
        </div>
        <label className="flex items-center gap-2 text-[14px] sm:col-span-2">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Đang bật
        </label>
        <FormError text={err} />
        <FormActions busy={busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}
