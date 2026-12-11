'use client';

import type { NoticeApp } from '@bvsv/shared';
import { apiFetch } from './auth';

/**
 * Web Push trên trình duyệt: đăng ký service worker, xin quyền, gửi subscription lên API.
 * Trạng thái: unsupported (trình duyệt không hỗ trợ), ios-install (iPhone chưa thêm vào màn hình chính),
 * server-off (máy chủ chưa cấu hình VAPID), denied (người dùng đã chặn), off, on.
 */
export type PushState = 'loading' | 'unsupported' | 'ios-install' | 'server-off' | 'denied' | 'off' | 'on';

const FLAG = 'bvsv-push';

export const isIos = () =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

export const pushSupported = () =>
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

export async function registerSw(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function serverConfig(): Promise<{ enabled: boolean; publicKey: string | null }> {
  const res = await apiFetch('/api/push/config');
  if (!res.ok) return { enabled: false, publicKey: null };
  return (await res.json()) as { enabled: boolean; publicKey: string | null };
}

async function currentSub(): Promise<PushSubscription | null> {
  const reg = await registerSw();
  return reg ? reg.pushManager.getSubscription() : null;
}

async function postSub(sub: PushSubscription, app: NoticeApp): Promise<boolean> {
  const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  const res = await apiFetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys, app }),
  });
  return res.ok;
}

/** Đọc trạng thái hiện tại. Nếu máy này đã bật thì gửi lại subscription (giữ đúng tài khoản và giao diện). */
export async function pushState(app: NoticeApp): Promise<PushState> {
  if (!pushSupported()) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
  const cfg = await serverConfig().catch(() => ({ enabled: false, publicKey: null }));
  if (!cfg.enabled) return 'server-off';
  if (Notification.permission === 'denied') return 'denied';
  const sub = await currentSub();
  if (!sub || Notification.permission !== 'granted' || localStorage.getItem(FLAG) !== 'on') return 'off';
  await postSub(sub, app).catch(() => false);
  return 'on';
}

/** Bật thông báo trên máy này (phải gọi từ một lần bấm của người dùng). Trả câu lỗi hoặc null. */
export async function enablePush(app: NoticeApp): Promise<string | null> {
  if (!pushSupported())
    return isIos()
      ? 'Trên iPhone: bấm nút Chia sẻ → "Thêm vào MH chính", mở ứng dụng từ màn hình chính rồi bật lại.'
      : 'Trình duyệt này không hỗ trợ thông báo đẩy.';
  const cfg = await serverConfig();
  if (!cfg.enabled || !cfg.publicKey) return 'Máy chủ chưa cấu hình thông báo đẩy (VAPID).';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted')
    return 'Bạn chưa cho phép thông báo. Mở cài đặt trang/ứng dụng để cho phép rồi thử lại.';
  const reg = await registerSw();
  if (!reg) return 'Không đăng ký được service worker.';
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  // Khóa máy chủ đổi thì subscription cũ không dùng được nữa: hủy, đăng ký lại.
  const want = keyBytes(cfg.publicKey);
  const have = sub?.options.applicationServerKey;
  if (sub && have && new Uint8Array(have).join() !== want.join()) {
    await sub.unsubscribe();
    sub = null;
  }
  try {
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
  } catch {
    return 'Không đăng ký được thông báo trên trình duyệt này.';
  }
  if (!(await postSub(sub, app))) return 'Không lưu được thiết bị lên máy chủ.';
  localStorage.setItem(FLAG, 'on');
  return null;
}

/** Tắt trên máy này (xóa ở máy chủ và trình duyệt). Gọi cả khi đăng xuất. */
export async function disablePush(): Promise<void> {
  try {
    localStorage.removeItem(FLAG);
    const sub = await currentSub();
    if (!sub) return;
    await apiFetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => undefined);
    await sub.unsubscribe();
  } catch {
    /* best effort */
  }
}

/** Số trên biểu tượng ứng dụng (PWA đã cài, nếu trình duyệt hỗ trợ). */
export function setBadge(n: number): void {
  const nav = navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (n > 0) void nav.setAppBadge?.(n).catch(() => undefined);
    else void nav.clearAppBadge?.().catch(() => undefined);
  } catch {
    /* không hỗ trợ */
  }
}
