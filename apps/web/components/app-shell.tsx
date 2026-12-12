'use client';

import { ClipboardCheck, KeyRound, LogOut, Menu, Radio, Search, TriangleAlert, Users, X } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { CommandPalette } from './command-palette';
import { ThemeToggle } from './theme-toggle';
import { useApi } from '../lib/use-api';
import { useAuth } from './auth-provider';
import { NotificationBell } from './notification-bell';
import { WorkUnitPicker, useWorkUnit } from './work-unit';
import { MOBILE_TABS, NAV } from '../lib/nav';

const TAB_ICONS = [Radio, TriangleAlert, ClipboardCheck, Users];

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-1.5 pb-4">
      <Image src="/logo.png" alt="Sao Vàng" width={34} height={34} priority />
      <div>
        <b className="text-sm tracking-[0.06em]">SAO VÀNG</b>
        <span className="block font-mono text-[10px] tracking-[0.14em] text-brand-700">CHẤM CÔNG</span>
      </div>
    </div>
  );
}

function SideNav({ onNavigate, badges }: { onNavigate?: () => void; badges: Record<string, number> }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Menu chính">
      {NAV.map((g) => (
        <div key={g.title}>
          <div className="hud mx-1.5 mt-3.5 mb-1.5">{g.title}</div>
          {g.items.map((it) => {
            const on = pathname === it.href || (it.ready && pathname.startsWith(`${it.href}/`));
            if (!it.ready)
              return (
                <div
                  key={it.href}
                  className="my-px flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13.5px] text-faint"
                  title="Chưa có, đang chờ làm"
                >
                  {it.label}
                  <span className="ml-auto font-mono text-[10px] tracking-wider">SẮP CÓ</span>
                </div>
              );
            return (
              <Link
                key={it.href}
                href={it.href}
                onClick={onNavigate}
                className={`my-px flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13.5px] hover:bg-brand-500/10 ${
                  on
                    ? 'bg-gradient-to-r from-brand-500/30 to-brand-500/5 font-semibold shadow-[inset_2px_0_0_#c9971a]'
                    : ''
                } ${it.ready ? '' : 'text-faint'}`}
              >
                {it.label}
                {badges[it.href] ? (
                  <span className="ml-auto rounded-[2px] bg-red-600 px-1.5 font-mono text-[10.5px] font-bold text-white">
                    {badges[it.href]}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const { me, logout, can } = useAuth();
  const { scoped } = useWorkUnit();
  const alerts = useApi<{ total: number }>(
    can('alerts.read') ? scoped('/api/alerts?active=true&pageSize=1') : null,
  );
  const toApprove = useApi<{ total: number }>(
    can('requests.approve') ? scoped('/api/requests?view=to_approve&status=pending&pageSize=1') : null,
  );
  const { reload: reloadAlerts } = alerts;
  const { reload: reloadApprove } = toApprove;
  useEffect(() => {
    const t = setInterval(() => {
      reloadAlerts();
      reloadApprove();
    }, 60_000);
    return () => clearInterval(t);
  }, [reloadAlerts, reloadApprove]);
  const badges: Record<string, number> = {
    '/quan-tri/canh-bao': alerts.data?.total ?? 0,
    '/quan-tri/don-giai-trinh': toApprove.data?.total ?? 0,
  };
  const initials = me.user.fullName
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
      {/* Menu trái (desktop) */}
      <aside className="sticky top-0 hidden h-dvh overflow-y-auto border-r border-[rgb(150_120_40/0.22)] bg-surface/45 p-3 backdrop-blur lg:block">
        <Brand />
        <SideNav badges={badges} />
      </aside>

      {/* Ngăn kéo menu (điện thoại / máy tính bảng) */}
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            aria-label="Đóng menu"
            className="absolute inset-0 bg-black/40"
            onClick={() => setOpen(false)}
          />
          <aside className="glass absolute inset-y-0 left-0 w-[270px] overflow-y-auto rounded-none p-3">
            <div className="flex items-start justify-between">
              <Brand />
              <button aria-label="Đóng" className="p-2" onClick={() => setOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <SideNav onNavigate={() => setOpen(false)} badges={badges} />
          </aside>
        </div>
      ) : null}

      <CommandPalette open={palette} onClose={() => setPalette(false)} />

      <div className="min-w-0 pb-20 lg:pb-6">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-[rgb(150_120_40/0.15)] bg-page/80 px-4 py-3 backdrop-blur lg:px-6">
          <button aria-label="Mở menu" className="-ml-1 p-1.5 lg:hidden" onClick={() => setOpen(true)}>
            <Menu size={20} />
          </button>
          <button
            onClick={() => setPalette(true)}
            className="glass hidden max-w-[460px] flex-1 items-center gap-2 px-3 py-2 text-left text-[13px] text-faint sm:flex"
          >
            <Search size={15} />
            <span className="flex-1">Tìm nhân sự, mục tiêu… (không cần gõ dấu)</span>
            <kbd className="font-mono text-[10.5px]">Ctrl K</kbd>
          </button>
          <button aria-label="Tìm nhanh" className="p-1.5 sm:hidden" onClick={() => setPalette(true)}>
            <Search size={18} />
          </button>
          <div className="ml-auto flex items-center gap-3 text-[13px]">
            <div className="hidden md:block">
              <WorkUnitPicker />
            </div>
            <ThemeToggle />
            <NotificationBell app="admin" />
            <div className="grid size-[30px] place-items-center rounded-full bg-ink font-mono text-xs font-bold text-brand-500">
              {initials}
            </div>
            <div className="hidden leading-tight md:block">
              <div className="font-semibold">{me.user.fullName}</div>
              <div className="flex items-center gap-1 text-[11.5px] text-muted">{me.user.username}</div>
            </div>
            <Link href="/quan-tri/doi-mat-khau" aria-label="Đổi mật khẩu" className="p-1.5">
              <KeyRound size={17} />
            </Link>
            <button aria-label="Đăng xuất" className="p-1.5" onClick={() => void logout()}>
              <LogOut size={17} />
            </button>
          </div>
        </header>
        {/* Điện thoại: ô phạm vi làm việc nằm hàng riêng dưới header cho đủ chỗ. */}
        <div className="px-4 pt-3 md:hidden [&:empty]:hidden">
          <WorkUnitPicker />
        </div>

        <main className="px-4 pt-4 lg:px-6">{children}</main>
      </div>

      {/* Thanh dưới cho điện thoại */}
      <nav
        aria-label="Điều hướng nhanh"
        className="glass fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 rounded-none lg:hidden"
      >
        {MOBILE_TABS.map((t, i) => {
          const Icon = TAB_ICONS[i]!;
          const on = pathname.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${on ? 'font-bold text-brand-700' : 'text-muted'}`}
            >
              <Icon size={19} />
              {t.label}
            </Link>
          );
        })}
        <button
          onClick={() => setOpen(true)}
          className="flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted"
        >
          <Menu size={19} />
          Thêm
        </button>
      </nav>
    </div>
  );
}
