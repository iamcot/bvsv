'use client';

import { ApiError, apiFetch } from './auth';
import { readError } from './use-api';

/** Công cụ cho trang điểm danh: GPS, ảnh, gửi lượt chấm và hàng đợi offline đơn giản (localStorage). */

export type Geo = { lat: number; lng: number; gpsAccuracyM: number };

/** Như `getPosition` nhưng phân biệt được trường hợp người dùng/trình duyệt chặn quyền vị trí. */
export function requestPosition(timeoutMs = 10_000): Promise<Geo | 'denied' | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          gpsAccuracyM: Math.round(p.coords.accuracy),
        }),
      (e) => resolve(e.code === e.PERMISSION_DENIED ? 'denied' : null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 15_000 },
    );
  });
}

export async function getPosition(timeoutMs = 10_000): Promise<Geo | null> {
  const p = await requestPosition(timeoutMs);
  return p === 'denied' ? null : p;
}

/** Thu nhỏ ảnh về tối đa 800px JPEG để gửi nhanh trên mạng yếu (API nhận tối đa 2 MB). */
export async function downscale(file: Blob, max = 800): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Không xử lý được ảnh'))), 'image/jpeg', 0.75),
  );
}

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
const dataUrlToBlob = async (u: string) => (await fetch(u)).blob();

export type PunchBody = Record<string, unknown> & { idempotencyKey: string };
export type QueuedPunch = { key: string; label: string; body: PunchBody; photo?: string; queuedAt: number };
export type PunchResult =
  | { status: 'ok'; duplicate: boolean; id?: string; at?: string }
  | { status: 'queued' }
  | { status: 'error'; message: string; code?: string };

const KEY = 'bvsv.outbox';
export const newKey = () => crypto.randomUUID();

export function loadQueue(): QueuedPunch[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as QueuedPunch[];
  } catch {
    return [];
  }
}
function saveQueue(q: QueuedPunch[]) {
  if (q.length) localStorage.setItem(KEY, JSON.stringify(q));
  else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event('bvsv-queue'));
}

const isNetworkError = (e: unknown) => e instanceof TypeError;

async function uploadPhoto(blob: Blob): Promise<string> {
  const res = await apiFetch('/api/uploads/attendance-photo', {
    method: 'POST',
    headers: { 'content-type': 'image/jpeg' },
    body: blob,
  });
  if (!res.ok) throw new ApiError(res.status, await readError(res));
  return ((await res.json()) as { photoKey: string }).photoKey;
}

async function send(body: PunchBody, photo?: Blob): Promise<PunchResult> {
  try {
    const b = { ...body };
    if (photo) b.photoKey = await uploadPhoto(photo);
    const res = await apiFetch('/api/attendance/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(b),
    });
    if (res.ok) {
      const j = (await res.json().catch(() => null)) as { id?: string; at?: string } | null;
      return { status: 'ok', duplicate: res.status === 200, id: j?.id, at: j?.at };
    }
    let code: string | undefined;
    try {
      code = ((await res.clone().json()) as { code?: string }).code;
    } catch {
      /* không phải JSON */
    }
    if (res.status >= 500) return { status: 'queued' };
    return { status: 'error', message: await readError(res), code };
  } catch (e) {
    if (isNetworkError(e)) return { status: 'queued' };
    return { status: 'error', message: e instanceof ApiError ? e.message : 'Không gửi được lượt chấm.' };
  }
}

/** Gửi lượt chấm. Mất mạng hoặc máy chủ lỗi thì xếp hàng, gửi lại sau với cùng idempotencyKey. */
export async function submitPunch(body: PunchBody, label: string, photo?: Blob): Promise<PunchResult> {
  const r = await send(body, photo);
  if (r.status !== 'queued') return r;
  const queued: QueuedPunch = {
    key: body.idempotencyKey,
    label,
    body: { ...body, offline: true, deviceAt: new Date().toISOString() },
    photo: photo ? await blobToDataUrl(photo) : undefined,
    queuedAt: Date.now(),
  };
  const q = loadQueue();
  if (!q.some((i) => i.key === queued.key)) saveQueue([...q, queued]);
  return r;
}

let flushing: Promise<{ sent: number; rejected: { label: string; message: string }[] }> | null = null;

/** Gửi lần lượt hàng đợi; dừng ở lỗi mạng đầu tiên; lỗi nghiệp vụ thì bỏ khỏi hàng đợi và báo lại. */
export function flushQueue() {
  flushing ??= (async () => {
    const out = { sent: 0, rejected: [] as { label: string; message: string }[] };
    try {
      let q = loadQueue();
      while (q.length) {
        const head = q[0]!;
        const r = await send(head.body, head.photo ? await dataUrlToBlob(head.photo) : undefined);
        if (r.status === 'queued') break;
        q = q.slice(1);
        saveQueue(q);
        if (r.status === 'ok') out.sent += 1;
        else out.rejected.push({ label: head.label, message: r.message });
      }
    } finally {
      flushing = null;
    }
    return out;
  })();
  return flushing;
}

export const discardQueued = (key: string) => saveQueue(loadQueue().filter((i) => i.key !== key));

export type FaceCandidate = {
  employeeId: string;
  fullName: string;
  score: number;
  verdict: 'match' | 'gray' | 'mismatch';
};
export type FaceIdentify = {
  result: 'match' | 'gray' | 'none';
  reason: 'no_face' | 'no_match' | 'nobody_enrolled' | null;
  candidates: FaceCandidate[];
  /** Có khi máy chủ đã tự chấm (điểm cao, đúng pool). Hoàn tác bằng `voidPunch`. */
  autoPunched?: { id: string; kind: 'in' | 'out'; employee?: { id: string; fullName: string } } | null;
  autoError?: { code: string; message: string };
};

/**
 * Chấm mặt trước: tải ảnh, máy chủ so với mọi nhân viên của mục tiêu. Điểm cao thì tự chấm luôn
 * (`autoPunched`); vùng xám trả top 3; không khớp thì chọn tay. Trả thêm `photoKey` để chấm xác nhận bằng cùng ảnh.
 */
export async function identifyFace(
  siteId: string,
  photo: Blob,
  kind: 'in' | 'out',
  key: string,
  geo: Geo | null,
  rosterEntryId?: string,
): Promise<FaceIdentify & { photoKey: string }> {
  const photoKey = await uploadPhoto(photo);
  const res = await apiFetch(`/api/attendance/sites/${siteId}/faces-identify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      photoKey,
      auto: { idempotencyKey: key, kind, ...(geo ?? {}), ...(rosterEntryId ? { rosterEntryId } : {}) },
    }),
  });
  if (!res.ok) throw new ApiError(res.status, await readError(res));
  return { ...((await res.json()) as FaceIdentify), photoKey };
}

/** Chấm xác nhận cho người đã chọn từ gợi ý nhận diện (cùng ảnh đã tải). */
export async function confirmFacePunch(
  siteId: string,
  employeeId: string,
  photoKey: string,
  kind: 'in' | 'out',
  key: string,
  geo: Geo | null,
): Promise<PunchResult> {
  const res = await apiFetch('/api/attendance/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      idempotencyKey: key,
      method: 'face',
      kind,
      siteId,
      employeeId,
      photoKey,
      ...(geo ?? {}),
    }),
  });
  if (res.ok) return { status: 'ok', duplicate: res.status === 200 };
  return { status: 'error', message: await readError(res) };
}

/** Hoàn tác lượt chấm vừa ghi (hủy bằng sự kiện void, còn nhật ký). */
export async function voidPunch(eventId: string, reason = 'Hoàn tác chấm mặt'): Promise<boolean> {
  const res = await apiFetch(`/api/attendance/events/${eventId}/void`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ reason }),
  });
  return res.ok;
}
