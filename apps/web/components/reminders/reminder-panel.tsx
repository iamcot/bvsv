'use client';

import { useState } from 'react';
import { Pill } from '../ui';
import { sendJson, useApi } from '../../lib/use-api';
import { ReminderForm, type ReminderRow } from './reminder-form';

const vn = (ymd: string | null) => (ymd ? ymd.split('-').reverse().join('/') : '-');

/** Danh sách việc nhắc (của một khách hàng hoặc tất cả) + thêm/sửa/xóa. Việc sinh nhật chỉ sửa trong hồ sơ khách hàng. */
export function ReminderPanel({
  customer,
  canWrite,
  showSubject,
}: {
  customer?: { id: string; name: string };
  canWrite: boolean;
  showSubject?: boolean;
}) {
  const q = customer ? `?subjectType=customer&subjectId=${customer.id}` : '';
  const { data, loading, error, reload } = useApi<ReminderRow[]>(`/api/reminders${q}`);
  const [edit, setEdit] = useState<ReminderRow | 'new' | null>(null);
  const [err, setErr] = useState('');

  async function remove(r: ReminderRow) {
    if (!window.confirm(`Xóa việc nhắc “${r.title}”?`)) return;
    setErr((await sendJson('DELETE', `/api/reminders/${r.id}`)) ?? '');
    reload();
  }
  async function toggle(r: ReminderRow) {
    const e = await sendJson('PUT', `/api/reminders/${r.id}`, {
      subjectType: r.subjectType,
      subjectId: r.subjectId,
      title: r.title,
      note: r.note,
      eventDate: r.eventDate,
      eventTime: r.eventTime,
      repeat: r.repeat,
      leadDays: r.leadDays,
      leadHours: r.leadHours,
      notifyDefaults: r.notifyDefaults,
      recipientIds: r.recipientIds,
      isActive: !r.isActive,
    });
    setErr(e ?? '');
    reload();
  }

  return (
    <div className="space-y-2">
      {canWrite ? (
        <div className="flex justify-end">
          <button className="btn btn-accent" onClick={() => setEdit('new')}>
            + Thêm việc nhắc
          </button>
        </div>
      ) : null}
      {err || error ? (
        <p role="alert" className="text-[14px] text-red-700">
          {err || error}
        </p>
      ) : null}
      {loading && !data ? <p className="text-muted">Đang tải…</p> : null}
      {data && data.length === 0 ? <p className="text-muted">Chưa có việc nhắc nào.</p> : null}
      <ul className="divide-y divide-slate-200/60">
        {(data ?? []).map((r) => (
          <li
            key={r.id}
            className={`flex flex-wrap items-start gap-2 py-2.5 ${r.isActive ? '' : 'opacity-60'}`}
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{r.title}</span>
                <Pill cls={r.kind === 'birthday' ? 'p-ok' : 'p-warn'}>{r.kindLabel}</Pill>
                {r.repeat === 'yearly' ? <Pill cls="p-warn">Hằng năm</Pill> : null}
                {!r.isActive ? <Pill cls="p-bad">Tắt</Pill> : null}
              </div>
              <div className="text-[13px] text-muted">
                {showSubject && r.subjectName ? `${r.subjectName} · ` : ''}
                {r.nextOccurrence ? `Lần tới ${vn(r.nextOccurrence)} ${r.eventTime}` : 'Đã qua'} · nhắc{' '}
                {r.leadText}
                {r.lastSentFor ? ` · đã nhắc cho ngày ${vn(r.lastSentFor)}` : ''}
                {r.note ? ` · ${r.note}` : ''}
              </div>
            </div>
            {canWrite && r.kind !== 'birthday' ? (
              <div className="flex gap-1">
                <button className="btn" onClick={() => void toggle(r)}>
                  {r.isActive ? 'Tắt' : 'Bật'}
                </button>
                <button className="btn" onClick={() => setEdit(r)}>
                  Sửa
                </button>
                <button className="btn" onClick={() => void remove(r)}>
                  Xóa
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {edit ? (
        <ReminderForm
          reminder={edit === 'new' ? undefined : edit}
          subject={customer ? { type: 'customer', ...customer } : undefined}
          onClose={() => setEdit(null)}
          onSaved={reload}
        />
      ) : null}
    </div>
  );
}
