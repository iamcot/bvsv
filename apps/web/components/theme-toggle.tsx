'use client';

import { Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';

const KEY = 'bvsv-theme';
const subs = new Set<() => void>();
const isDark = () => document.documentElement.classList.contains('dark');

function subscribe(cb: () => void) {
  subs.add(cb);
  return () => subs.delete(cb);
}

function toggle() {
  const next = !isDark();
  document.documentElement.classList.toggle('dark', next);
  try {
    localStorage.setItem(KEY, next ? 'dark' : 'light');
  } catch {
    /* trình duyệt chặn localStorage: chỉ đổi cho phiên này */
  }
  subs.forEach((f) => f());
}

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  return (
    <button
      aria-label={dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
      className="p-1.5"
      onClick={toggle}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
