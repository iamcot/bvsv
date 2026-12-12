'use client';

import { ClipboardCheck, ListChecks, ScanFace, User, Users } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { flushQueue, loadQueue } from '../../lib/punch';
import { isAdminUser } from '../../lib/auth';
import { useAuth } from '../auth-provider';
import { NotificationBell } from '../notification-bell';
import { ThemeToggle } from '../theme-toggle';

const TABS = [
  { href: '/', label: 'Trực ca', icon: ClipboardCheck },
  {
    href: '/thao-tac',
    label: 'Thao tác',
    icon: ListChecks,
    perms: ['requests.write', 'dispatch.write', 'alerts.read'],
  },
  { href: '/nhan-vien', label: 'Nhân viên', icon: Users, perms: ['roster.read'] },
  { href: '/toi', label: 'Tôi', icon: User },
];

/** Vỏ giao diện điểm danh: mobile-first, thanh tab dưới, tự gửi hàng đợi offline khi có mạng. */
export function FieldShell({ children }: { children: ReactNode }) {
  const { me, can } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [queued, setQueued] = useState(0);
  const [note, setNote] = useState('');

  useEffect(() => {
    const upd = () => setQueued(loadQueue().length);
    const run = async () => {
      if (!loadQueue().length) return;
      const r = await flushQueue();
      upd();
      if (r.rejected.length) setNote(`${r.rejected.length} lượt chấm bị từ chối: ${r.rejected[0]!.message}`);
      else if (r.sent) setNote(`Đã gửi ${r.sent} lượt chấm chờ đồng bộ.`);
    };
    upd();
    void run();
    window.addEventListener('online', run);
    window.addEventListener('bvsv-queue', upd);
    const t = setInterval(run, 60_000);
    return () => {
      window.removeEventListener('online', run);
      window.removeEventListener('bvsv-queue', upd);
      clearInterval(t);
    };
  }, []);

  const admin = isAdminUser(me.permissions);
  return (
    <div className="field-app mx-auto flex min-h-dvh max-w-[640px] flex-col pb-[104px]">
      <header className="fx-hdr sticky top-0 z-20 flex items-center gap-2 px-3 py-2">
        <Image src="/logo.png" alt="" width={28} height={28} />
        <b className="text-[14px]">Điểm danh</b>
        <span className="ml-auto truncate text-xs !text-white/85">{me.user.fullName}</span>
        {admin ? (
          <Link href="/quan-tri/tong-quan" className="btn !px-2 !py-1 text-xs">
            Quản trị
          </Link>
        ) : null}
        <span className="flex items-center text-white">
          <ThemeToggle />
          <NotificationBell app="field" />
        </span>
      </header>
      {queued > 0 ? (
        <Link href="/toi" className="bg-amber-100 px-3 py-1.5 text-center text-[12.5px] text-amber-900">
          {queued} lượt chấm đang chờ gửi (mất mạng). Chạm để xem.
        </Link>
      ) : null}
      {note ? (
        <button
          className="bg-sky-100 px-3 py-1.5 text-center text-[12.5px] text-sky-900"
          onClick={() => setNote('')}
        >
          {note}
        </button>
      ) : null}
      <main className="flex-1 p-3">{children}</main>
      <nav className="fx-nav" aria-label="Điều hướng">
        {(() => {
          const tabs = TABS.filter((t) => !t.perms || t.perms.some((p) => can(p)));
          const mid = Math.ceil(tabs.length / 2);
          const items = tabs.map((t) => {
            const on = t.href === '/' ? pathname === '/' : pathname.startsWith(t.href);
            return (
              <Link key={t.href} href={t.href} className="tab" aria-current={on ? 'page' : undefined}>
                <t.icon size={24} strokeWidth={2.2} />
                {t.label}
              </Link>
            );
          });
          if (can('attendance.write'))
            items.splice(
              mid,
              0,
              <button
                key="scan"
                className="fx-fab"
                aria-label="Nhận diện khuôn mặt để chấm công"
                onClick={() => {
                  if (pathname === '/') window.dispatchEvent(new Event('bvsv-scan'));
                  else router.push('/?scan=1');
                }}
              >
                <ScanFace size={34} strokeWidth={2.3} />
              </button>,
            );
          return items;
        })()}
      </nav>
    </div>
  );
}
