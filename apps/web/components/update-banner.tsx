'use client';

import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';

const CURRENT = process.env.NEXT_PUBLIC_BUILD_ID ?? '';

/**
 * Báo "Có bản mới": app cài trên điện thoại (PWA) giữ trang cũ trong bộ nhớ nên không tự lấy bản mới.
 * Hỏi máy chủ mã bản dựng khi mở lại app và mỗi 5 phút; khác mã đang chạy thì hiện thanh chạm để tải lại.
 */
export function UpdateBanner() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    if (!CURRENT) return;
    const check = async () => {
      try {
        const r = await fetch('/version', { cache: 'no-store' });
        if (!r.ok) return;
        const { build } = (await r.json()) as { build?: string };
        if (build && build !== CURRENT) setStale(true);
      } catch {
        /* mất mạng: bỏ qua */
      }
    };
    void check();
    const t = setInterval(check, 5 * 60_000);
    const vis = () => {
      if (!document.hidden) void check();
    };
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('online', check);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('online', check);
    };
  }, []);
  if (!stale) return null;
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="fixed inset-x-3 top-3 z-[100] mx-auto flex max-w-[420px] items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-[14px] font-bold text-black shadow-lg"
    >
      <RefreshCw size={16} /> Có bản mới, chạm để cập nhật
    </button>
  );
}
