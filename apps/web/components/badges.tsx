'use client';

import { Alert } from 'antd';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { createContext, useContext } from 'react';

export type BadgeTone = 'red' | 'orange' | 'gray';
/** Một nguồn đếm duy nhất cho badge menu, dòng diễn giải đầu trang và số trên tab (xem MenuBadgesService ở API). */
export type MenuBadge = {
  count: number;
  tone: BadgeTone;
  /** Diễn giải ngắn, ghép sau số: "2" + "khách có hợp đồng nhưng chưa có MST". */
  text: string;
  /** Bộ lọc/tab của trang cho đúng tập này; menu và dòng diễn giải mở thẳng vào đó. */
  query?: string;
  /** Số trên từng tab/bộ lọc của trang. */
  tabs?: Record<string, number>;
};

export const BadgesContext = createContext<Record<string, MenuBadge>>({});

/** Các badge của trang hiện tại (khóa = đường dẫn, có thể kèm `?query` khi nhiều mục chung một trang). */
export function usePageBadges(): { key: string; path: string; badge: MenuBadge }[] {
  const badges = useContext(BadgesContext);
  const pathname = usePathname();
  const search = useSearchParams();
  const all = Object.entries(badges)
    .map(([key, badge]) => ({ key, path: key.split('?')[0]!, badge }))
    .filter((x) => x.path === pathname && x.badge.count > 0);
  // Nhiều mục chung một trang (vd. nghiệm thu): có tab trên địa chỉ thì chỉ lấy mục khớp tab đó.
  const withQuery = all.filter((x) => x.key.includes('?'));
  if (withQuery.length) {
    const hit = withQuery.filter((x) => {
      const [k, v] = x.key.split('?')[1]!.split('=') as [string, string];
      return search.get(k) === v;
    });
    return hit.length ? hit : withQuery;
  }
  return all;
}

/** Số trên tab/bộ lọc của trang hiện tại: `useBadgeTab('missing')`; undefined = không có số. */
export function useBadgeTab(tab: string): number | undefined {
  const pages = usePageBadges();
  for (const p of pages) if (p.badge.tabs && tab in p.badge.tabs) return p.badge.tabs[tab];
  return undefined;
}

/** Gắn số vào nhãn tab: `withCount('Đang mở', n)` → "Đang mở (n)"; bỏ qua khi không có số. */
export const withCount = (label: string, n: number | undefined) => (n ? `${label} (${n})` : label);

const ALERT_TYPE = { red: 'error', orange: 'warning', gray: 'info' } as const;

/** Dòng diễn giải ở đầu trang cho badge của mục menu này; bấm vào thì lọc đúng danh sách đó. */
export function BadgeNote() {
  const pages = usePageBadges();
  const search = useSearchParams();
  if (!pages.length) return null;
  return (
    <div className="mb-3 space-y-2">
      {pages.map(({ key, path, badge }) => {
        const q = badge.query;
        const [qk, qv] = (q ?? '').split('=') as [string, string];
        const active = q ? search.get(qk) === qv : true;
        const msg = (
          <span>
            <b>{badge.count}</b> {badge.text}
            {q && !active ? (
              <>
                {' · '}
                <Link href={`${path}?${q}`}>Xem danh sách</Link>
              </>
            ) : null}
          </span>
        );
        return <Alert key={key} showIcon banner type={ALERT_TYPE[badge.tone]} title={msg} />;
      })}
    </div>
  );
}
