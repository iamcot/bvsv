'use client';

import { useEffect, useState } from 'react';

/**
 * Liên kết giữa các chức năng: trang đích nhận `?from=<đường dẫn>&fromLabel=<tên>` để hiện nút quay lại trang bắt đầu,
 * và tham số điền sẵn (vd. `site`, `date`, `shift`). Đọc từ `window.location` để không cần Suspense.
 */
export function useQuery(): URLSearchParams | null {
  const [q, setQ] = useState<URLSearchParams | null>(null);
  useEffect(() => setQ(new URLSearchParams(window.location.search)), []);
  return q;
}

/** Chỉ nhận đường dẫn nội bộ (chống chuyển hướng ra ngoài). */
export function safeFrom(v: string | null | undefined): string | null {
  return v && v.startsWith('/') && !v.startsWith('//') ? v : null;
}

export function useReturnTo(): { href: string; label: string } | null {
  const q = useQuery();
  const href = safeFrom(q?.get('from'));
  return href ? { href, label: q?.get('fromLabel') || 'trang trước' } : null;
}

/** Tạo link kèm tham số; bỏ qua giá trị rỗng. */
export function link(path: string, params: Record<string, string | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/** Đường dẫn hiện tại (kèm query) để làm `from`. */
export const here = () =>
  typeof window === 'undefined' ? '' : window.location.pathname + window.location.search;
