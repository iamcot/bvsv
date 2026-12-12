'use client';

import { describeNotice, type NoticeApp, type NoticePayload } from '@bvsv/shared';
import { Bell, BellOff, BellRing } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fmtDuration, minutesSince } from '../lib/alerts';
import { apiFetch } from '../lib/auth';
import { disablePush, enablePush, isIos, pushState, registerSw, setBadge, type PushState } from '../lib/push';
import { sendJson } from '../lib/use-api';

type Notice = { id: string; payload: NoticePayload; createdAt: string; readAt: string | null };

const POLL_MS = 30_000;

/**
 * Chuông thông báo dùng chung cho trang điểm danh (`app="field"`) và quản trị (`app="admin"`): số chưa đọc, danh sách
 * gần đây (bấm mở đúng trang), và bật/tắt thông báo đẩy (Web Push) trên máy này.
 */
export function NotificationBell({ app }: { app: NoticeApp }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<Notice[] | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const loadCount = useCallback(async () => {
    try {
      const res = await apiFetch('/api/notifications/unread-count');
      if (!res.ok) return;
      const n = ((await res.json()) as { unread: number }).unread;
      setUnread(n);
      setBadge(n);
    } catch {
      /* mất mạng: giữ số cũ */
    }
  }, []);
  const loadList = useCallback(async () => {
    try {
      const res = await apiFetch('/api/notifications?limit=30');
      if (res.ok) setItems((await res.json()) as Notice[]);
    } catch {
      /* giữ danh sách cũ */
    }
  }, []);

  useEffect(() => {
    void registerSw();
    void loadCount();
    const t = setInterval(() => void loadCount(), POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && void loadCount();
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { type?: string; url?: string } | null;
      if (d?.type === 'bvsv-notice') void loadCount();
      if (d?.type === 'bvsv-open' && d.url) router.push(new URL(d.url).pathname);
    };
    document.addEventListener('visibilitychange', onVisible);
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker?.removeEventListener('message', onMsg);
    };
  }, [loadCount, router]);

  useEffect(() => {
    if (open) void loadList();
  }, [open, unread, loadList]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  async function openItem(n: Notice) {
    setOpen(false);
    if (!n.readAt) {
      await sendJson('POST', `/api/notifications/${n.id}/read`);
      void loadCount();
    }
    router.push(describeNotice(n.payload, app).url);
  }
  async function readAll() {
    await sendJson('POST', '/api/notifications/read-all');
    await Promise.all([loadCount(), loadList()]);
  }

  return (
    <div className="relative" ref={box}>
      <button
        aria-label="Thông báo"
        className="relative grid min-h-11 min-w-11 place-items-center"
        onClick={() => setOpen((o) => !o)}
      >
        <Bell size={18} />
        {unread ? (
          <span className="absolute top-0 right-0 rounded-full bg-[#ff4d4f] px-1.5 text-[10px] leading-4 font-medium text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="glass !bg-surface fixed inset-x-2 top-14 z-50 p-2 !text-[var(--c-ink)] shadow-lg sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-[360px]">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="hud">Thông báo{unread ? ` · ${unread} chưa đọc` : ''}</span>
            {unread ? (
              <button className="text-xs underline" onClick={() => void readAll()}>
                Đánh dấu đã đọc hết
              </button>
            ) : null}
          </div>
          <PushToggle app={app} inviteOnly />
          <ul className="max-h-[60vh] overflow-y-auto">
            {(items ?? []).map((n) => {
              const t = describeNotice(n.payload, app);
              return (
                <li key={n.id} className="border-t border-[var(--c-line)]">
                  <button
                    onClick={() => void openItem(n)}
                    className={`flex w-full gap-2 px-2 py-2 text-left text-[14px] ${n.readAt ? 'opacity-70' : ''}`}
                  >
                    <span
                      className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? 'bg-transparent' : 'bg-red-600'}`}
                    />
                    <span className="min-w-0">
                      <b className="block">{t.title}</b>
                      {t.body ? <span className="block text-[14px]">{t.body}</span> : null}
                      <span className="block text-xs text-muted">
                        {fmtDuration(minutesSince(n.createdAt))} trước
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {items && items.length === 0 ? (
              <li className="p-4 text-center text-xs text-muted">Chưa có thông báo.</li>
            ) : null}
            {!items ? <li className="p-4 text-center text-xs text-muted">Đang tải…</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** Dòng bật/tắt thông báo đẩy trên máy này + gửi thử. */
export function PushToggle({ app, inviteOnly = false }: { app: NoticeApp; inviteOnly?: boolean }) {
  const [state, setState] = useState<PushState>('loading');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let alive = true;
    void pushState(app).then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, [app]);

  async function on() {
    setBusy(true);
    setMsg('');
    const err = await enablePush(app);
    setMsg(err ?? '');
    setState(await pushState(app));
    setBusy(false);
  }
  async function off() {
    setBusy(true);
    await disablePush();
    setState(await pushState(app));
    setMsg('');
    setBusy(false);
  }
  async function test() {
    setBusy(true);
    try {
      const res = await apiFetch('/api/push/test', { method: 'POST' });
      const r = res.ok ? ((await res.json()) as { push: { sent: number } | null }) : null;
      setMsg(
        r?.push?.sent
          ? `Đã gửi tới ${r.push.sent} máy. Nếu không thấy, kiểm tra chế độ Không làm phiền.`
          : 'Chưa gửi được tới máy nào.',
      );
    } finally {
      setBusy(false);
    }
  }

  const line = (icon: React.ReactNode, text: string, action?: React.ReactNode) => (
    <div className="mx-1 mb-1 rounded-[3px] bg-[var(--c-surface2)] px-2 py-1.5 text-[14px]">
      <div className="flex items-center gap-2">
        {icon}
        <span className="flex-1">{text}</span>
        {action}
      </div>
      {msg ? <div className="mt-1 text-xs text-muted">{msg}</div> : null}
    </div>
  );

  // Trong popup chuông: chỉ mời bật khi chưa bật; đã bật thì quản lý ở trang Tài khoản.
  if (inviteOnly && (state === 'on' || state === 'loading' || state === 'server-off')) return null;
  switch (state) {
    case 'loading':
      return null;
    case 'unsupported':
      return line(<BellOff size={15} />, 'Trình duyệt này không nhận được thông báo đẩy.');
    case 'ios-install':
      return line(
        <BellOff size={15} />,
        'iPhone: bấm Chia sẻ → "Thêm vào MH chính", mở ứng dụng từ màn hình chính để bật thông báo.',
      );
    case 'server-off':
      return line(<BellOff size={15} />, 'Máy chủ chưa bật thông báo đẩy.');
    case 'denied':
      return line(
        <BellOff size={15} />,
        isIos()
          ? 'Thông báo đang bị chặn: Cài đặt → Thông báo → Sao Vàng.'
          : 'Thông báo đang bị chặn: bấm biểu tượng ổ khóa cạnh địa chỉ trang để cho phép.',
      );
    case 'off':
      return line(
        <BellOff size={15} />,
        'Nhận thông báo trên máy này khi không mở trang.',
        <button className="btn-accent btn !px-3 text-sm" disabled={busy} onClick={() => void on()}>
          Bật
        </button>,
      );
    case 'on':
      return line(
        <BellRing size={15} className="text-brand-700" />,
        'Máy này đang nhận thông báo.',
        <span className="flex gap-1">
          <button className="btn !px-3 text-sm" disabled={busy} onClick={() => void test()}>
            Gửi thử
          </button>
          <button className="btn !px-3 text-sm" disabled={busy} onClick={() => void off()}>
            Tắt
          </button>
        </span>,
      );
  }
}
