'use client';

import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CUSTOMERS, EMPLOYEES } from '../lib/mock';
import { NAV } from '../lib/nav';
import { matches } from '../lib/text';

type Item = { group: string; label: string; hint?: string; href: string };

const PAGES: Item[] = NAV.flatMap((g) =>
  g.items
    .filter((i) => i.ready)
    .map((i) => ({ group: 'Màn hình', label: i.label, hint: g.title, href: i.href })),
).filter((p, i, all) => all.findIndex((x) => x.href === p.href) === i);

/** Hộp tìm nhanh Ctrl/⌘ K: màn hình, nhân sự, mục tiêu. Dữ liệu giả cho tới khi có API tìm kiếm. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const items = useMemo(() => {
    const emp: Item[] = EMPLOYEES.filter((e) => q && matches(`${e.name} ${e.cccdLast4} ${e.phone}`, q))
      .slice(0, 5)
      .map((e) => ({
        group: 'Nhân sự',
        label: e.name,
        hint: `${e.title} · ${e.branchName}`,
        href: '/quan-tri/nhan-su',
      }));
    const sites: Item[] = CUSTOMERS.flatMap((c) => c.sites)
      .filter((s) => q && matches(`${s.name} ${s.code} ${s.address}`, q))
      .slice(0, 5)
      .map((s) => ({
        group: 'Mục tiêu',
        label: s.name,
        hint: s.code,
        href: `/quan-tri/khach-hang?q=${encodeURIComponent(s.name)}`,
      }));
    return [...PAGES.filter((p) => matches(p.label, q)), ...emp, ...sites].slice(0, 12);
  }, [q]);

  useEffect(() => {
    if (open) {
      setQ('');
      setIdx(0);
      setTimeout(() => input.current?.focus(), 0);
    }
  }, [open]);

  if (!open) return null;

  function go(it: Item | undefined) {
    if (!it) return;
    onClose();
    router.push(it.href);
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-start justify-center bg-black/40 p-4 pt-[12vh]"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-label="Tìm nhanh"
        className="glass !bg-surface w-full max-w-[560px] overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setIdx((i) => Math.min(i + 1, items.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setIdx((i) => Math.max(i - 1, 0));
          } else if (e.key === 'Enter') go(items[idx]);
        }}
      >
        <div className="flex items-center gap-2 border-b border-[var(--c-line)] px-3">
          <Search size={16} className="text-faint" />
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setIdx(0);
            }}
            placeholder="Tìm màn hình, nhân sự, mục tiêu… (không cần gõ dấu)"
            className="h-12 flex-1 bg-transparent text-[14px] outline-none"
          />
          <kbd className="text-xs text-faint">Esc</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-1.5">
          {items.map((it, i) => (
            <li key={`${it.group}-${it.label}-${i}`}>
              <button
                className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[14px] ${i === idx ? 'bg-brand-500/25' : ''}`}
                onMouseEnter={() => setIdx(i)}
                onClick={() => go(it)}
              >
                <span className="hud w-20 shrink-0">{it.group}</span>
                <span className="font-medium">{it.label}</span>
                {it.hint ? <span className="ml-auto truncate text-xs text-muted">{it.hint}</span> : null}
              </button>
            </li>
          ))}
          {items.length === 0 ? (
            <li className="p-6 text-center text-[14px] text-muted">Không tìm thấy.</li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}
