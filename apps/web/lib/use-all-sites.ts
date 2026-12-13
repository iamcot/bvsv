'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from './auth';

/** Tải đủ mọi trang `/api/sites` (API tối đa 200 dòng/trang) cho màn cần cả danh sách mục tiêu. */
export function useAllSites<T extends { id: string }>(basePath: string) {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    setLoading(true);
    void (async () => {
      const all: T[] = [];
      try {
        for (let page = 1; page <= 50; page++) {
          const sep = basePath.includes('?') ? '&' : '?';
          const res = await apiFetch(`${basePath}${sep}pageSize=200&page=${page}`);
          if (!res.ok) throw new Error('fail');
          const body = (await res.json()) as { items: T[]; total: number };
          all.push(...body.items);
          if (all.length >= body.total || body.items.length === 0) break;
        }
        if (alive) {
          setItems(all);
          setError('');
        }
      } catch {
        if (alive) setError('Không tải được danh sách mục tiêu.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [basePath]);
  return { data: { items }, loading, error };
}
