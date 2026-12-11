'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/auth';

const initials = (name: string) => {
  const w = name.trim().split(/\s+/);
  return ((w.length > 1 ? w[w.length - 2]![0] : '') + (w[w.length - 1]?.[0] ?? '')).toUpperCase();
};

/** Ảnh hồ sơ nhân viên (tải kèm token); chưa có ảnh thì hiện chữ cái đầu. */
export function Avatar({
  siteId,
  employeeId,
  name,
  hasPhoto,
  size = 64,
}: {
  siteId: string;
  employeeId: string;
  name: string;
  hasPhoto: boolean;
  size?: number;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!hasPhoto) return;
    let alive = true;
    let obj: string | null = null;
    void (async () => {
      try {
        const res = await apiFetch(`/api/attendance/sites/${siteId}/photos/${employeeId}`);
        if (!res.ok || !alive) return;
        obj = URL.createObjectURL(await res.blob());
        setUrl(obj);
      } catch {
        /* giữ chữ cái đầu */
      }
    })();
    return () => {
      alive = false;
      if (obj) URL.revokeObjectURL(obj);
    };
  }, [siteId, employeeId, hasPhoto]);

  const style = { width: size, height: size };
  if (url) return <img src={url} alt={name} style={style} className="rounded-full object-cover" />;
  return (
    <div
      style={{ ...style, fontSize: size * 0.36 }}
      className="flex items-center justify-center rounded-full bg-brand-500/25 font-extrabold text-ink"
      aria-hidden
    >
      {initials(name)}
    </div>
  );
}
