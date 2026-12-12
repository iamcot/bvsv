'use client';

import { useState } from 'react';
import type { BoardShift } from '../../lib/field-board';
import { postJson } from '../../lib/use-api';

/** Chỉ huy mục tiêu xin người bù cho ca đang xem; cán bộ nghiệp vụ/hành chính nhận ở Cảnh báo và tạo lệnh điều động. */
export function StaffRequestSheet({
  siteId,
  siteName,
  shift,
  onClose,
}: {
  siteId: string;
  siteName: string;
  shift: BoardShift;
  onClose: () => void;
}) {
  const gap = shift.posts.reduce((n, p) => n + (p.gap ?? 0), 0);
  const [count, setCount] = useState(gap > 0 ? String(gap) : '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function send() {
    setBusy(true);
    setMsg(null);
    const { error } = await postJson('/api/alerts/staff-requests', {
      siteId,
      workDate: shift.workDate,
      shiftTemplateId: shift.shift.id,
      headcount: count.trim() ? Number(count) : undefined,
      reason: reason.trim(),
    });
    setBusy(false);
    setMsg(
      error
        ? { ok: false, text: error }
        : { ok: true, text: 'Đã gửi. Cán bộ nghiệp vụ và hành chính chi nhánh đã nhận thông báo.' },
    );
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end bg-black/50 sm:items-center sm:justify-center"
      role="dialog"
      aria-modal
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="glass w-full max-w-[520px] space-y-3 rounded-t-xl p-4 sm:rounded-xl">
        <div className="flex items-start gap-2">
          <div>
            <h2 className="text-[15px] font-extrabold">Xin người bù</h2>
            <p className="text-xs text-muted">
              {siteName} · {shift.shift.name} {shift.shift.startTime}–{shift.shift.endTime} ·{' '}
              {shift.workDate.split('-').reverse().join('/')}
            </p>
          </div>
          <button className="btn ml-auto !px-2.5" onClick={onClose} aria-label="Đóng">
            ✕
          </button>
        </div>
        {msg?.ok ? null : (
          <>
            <label className="block text-[13px]">
              Số người cần thêm (không bắt buộc)
              <input
                className="input mt-1"
                type="number"
                min={1}
                max={50}
                inputMode="numeric"
                value={count}
                onChange={(e) => setCount(e.target.value)}
              />
            </label>
            <label className="block text-[13px]">
              Lý do (bắt buộc, tối thiểu 3 ký tự)
              <textarea
                className="input mt-1 min-h-20"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                placeholder="Ví dụ: 2 người báo ốm, khách yêu cầu tăng cường"
              />
              <span className="text-[11px] text-muted">
                {reason.trim().length < 3
                  ? `Nhập thêm ${3 - reason.trim().length} ký tự để gửi.`
                  : `${reason.trim().length}/500`}
              </span>
            </label>
          </>
        )}
        {msg ? (
          <p role="alert" className={`rounded-md px-3 py-2 text-[13px] ${msg.ok ? 'note-ok' : 'note-bad'}`}>
            {msg.text}
          </p>
        ) : null}
        {msg?.ok ? (
          <button className="btn w-full" onClick={onClose}>
            Đóng
          </button>
        ) : (
          <button
            className="btn btn-accent w-full !py-3"
            disabled={busy || reason.trim().length < 3 || (count.trim() !== '' && !(Number(count) >= 1))}
            onClick={() => void send()}
          >
            {busy ? 'Đang gửi…' : 'Gửi yêu cầu'}
          </button>
        )}
      </div>
    </div>
  );
}
