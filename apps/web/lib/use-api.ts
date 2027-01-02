'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiFetch } from './auth';

/** Đọc lỗi API thành câu tiếng Việt cho người dùng. */
export async function readError(res: Response): Promise<string> {
  try {
    const b = (await res.json()) as { message?: string | string[]; error?: string };
    if (typeof b.message === 'string') return b.message;
    if (Array.isArray(b.message)) return b.message.join('; ');
    if (typeof b.error === 'string') return b.error;
  } catch {
    /* không phải JSON */
  }
  if (res.status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  if (res.status === 413) return 'File quá lớn so với giới hạn của máy chủ.';
  if (res.status === 401) return 'Phiên đăng nhập đã hết hạn, hãy đăng nhập lại.';
  if (res.status >= 502 && res.status <= 504) return 'Máy chủ đang bận hoặc không phản hồi, thử lại sau ít phút.';
  return `Có lỗi xảy ra (mã ${res.status}), vui lòng thử lại.`;
}

/** GET JSON có tải lại. `path` là null thì chưa gọi. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(path !== null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (path === null) return;
    let alive = true;
    setLoading(true);
    void (async () => {
      try {
        const res = await apiFetch(path);
        if (!alive) return;
        if (!res.ok) setError(await readError(res));
        else {
          setData((await res.json()) as T);
          setError('');
        }
      } catch (e) {
        if (alive) setError(e instanceof ApiError ? e.message : 'Không kết nối được máy chủ.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [path, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  // Kéo xuống để làm mới (app cài PWA không có làm mới của trình duyệt): mọi nơi dùng useApi tải lại.
  useEffect(() => {
    window.addEventListener('bvsv-refresh', reload);
    return () => window.removeEventListener('bvsv-refresh', reload);
  }, [reload]);
  return { data, error, loading, reload };
}

export async function sendJson(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<string | null> {
  try {
    const res = await apiFetch(path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return res.ok ? null : await readError(res);
  } catch (e) {
    return e instanceof ApiError ? e.message : 'Không kết nối được máy chủ.';
  }
}

/** POST JSON và đọc lại thân trả về (vd. id bản ghi vừa tạo). */
export async function postJson<T>(
  path: string,
  body: unknown,
): Promise<{ data: T | null; error: string | null }> {
  try {
    const res = await apiFetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) return { data: null, error: await readError(res) };
    return { data: (await res.json()) as T, error: null };
  } catch (e) {
    return { data: null, error: e instanceof ApiError ? e.message : 'Không kết nối được máy chủ.' };
  }
}

/** Tải file (Excel…) từ API về máy; trả về thông báo lỗi nếu có. */
export async function downloadFile(path: string, filename: string): Promise<string | null> {
  try {
    const res = await apiFetch(path);
    if (!res.ok) return await readError(res);
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.message : 'Không kết nối được máy chủ.';
  }
}
