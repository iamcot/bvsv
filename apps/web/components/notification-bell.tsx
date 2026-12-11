'use client';

import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ALERT_KIND, fmtDuration, minutesSince } from '../lib/alerts';
import { sendJson, useApi } from '../lib/use-api';
import { useAuth } from './auth-provider';

type Notice = {
  id: string;
  payload: {
    kind?: string;
    alertKind?: string;
    level?: number;
    escalated?: boolean;
    expected?: number;
    actual?: number;
  };
  createdAt: string;
  readAt: string | null;
};

/** Chuông thông báo trong ứng dụng: thông báo cảnh báo/leo thang gửi cho chính người dùng. */
export function NotificationBell() {
  const { can } = useAuth();
  const allowed = can('alerts.read');
  const { data, reload } = useApi<Notice[]>(allowed ? '/api/notifications?unread=true' : null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    const t = setInterval(reload, 60_000);
    return () => clearInterval(t);
  }, [allowed, reload]);

  if (!allowed) return null;
  const items = data ?? [];

  async function markAll() {
    await Promise.all(items.map((n) => sendJson('POST', `/api/notifications/${n.id}/read`)));
    reload();
  }

  return (
    <div className="relative">
      <button aria-label="Thông báo" className="relative p-1.5" onClick={() => setOpen((o) => !o)}>
        <Bell size={18} />
        {items.length ? (
          <span className="absolute top-0 right-0 rounded-[2px] bg-red-600 px-1 font-mono text-[9.5px] font-bold text-white">
            {items.length > 99 ? '99+' : items.length}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="glass !bg-surface absolute right-0 z-50 mt-2 w-[320px] max-w-[90vw] p-2">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="hud">Thông báo chưa đọc</span>
            {items.length ? (
              <button className="text-xs underline" onClick={() => void markAll()}>
                Đánh dấu đã đọc
              </button>
            ) : null}
          </div>
          <ul className="max-h-[50vh] overflow-y-auto">
            {items.map((n) => (
              <li key={n.id} className="border-t border-[var(--c-line)] px-2 py-2 text-[13px]">
                <Link href="/quan-tri/canh-bao" onClick={() => setOpen(false)} className="block">
                  <b>{ALERT_KIND[n.payload.alertKind ?? ''] ?? 'Thông báo'}</b>
                  {n.payload.level ? ` · cấp ${n.payload.level}` : ''}
                  {n.payload.escalated ? ' (leo thang)' : ''}
                  <div className="text-xs text-muted">{fmtDuration(minutesSince(n.createdAt))} trước</div>
                </Link>
              </li>
            ))}
            {items.length === 0 ? (
              <li className="p-4 text-center text-xs text-muted">Không có thông báo mới.</li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
