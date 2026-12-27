'use client';

import { ClipboardCheck, ListChecks, Loader2, ScanFace, User, Users } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BrandName } from '../brand-name';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { flushQueue, loadQueue } from '../../lib/punch';
import { isAdminUser } from '../../lib/auth';
import { useAuth } from '../auth-provider';
import { NotificationBell } from '../notification-bell';
import { ThemeToggle } from '../theme-toggle';

const TABS = [
  { href: '/', label: 'Chấm công', icon: ClipboardCheck },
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
  // Kéo xuống ở đầu trang để làm mới dữ liệu (PWA trên iPhone không có làm mới sẵn).
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const pullRef = useRef<{ y0: number; d: number } | null>(null);
  useEffect(() => {
    const start = (e: TouchEvent) => {
      const t = e.target as HTMLElement | null;
      // Không kéo khi đang ở trong khung cuộn riêng, cửa sổ nổi hay camera.
      if (
        window.scrollY > 0 ||
        t?.closest('[role="dialog"], video, input, textarea, select, .ant-select-dropdown')
      ) {
        pullRef.current = null;
        return;
      }
      pullRef.current = { y0: e.touches[0]!.clientY, d: 0 };
    };
    const move = (e: TouchEvent) => {
      const p = pullRef.current;
      if (!p) return;
      const d = e.touches[0]!.clientY - p.y0;
      if (d <= 0 || window.scrollY > 0) {
        p.d = 0;
        setPull(0);
        return;
      }
      p.d = d;
      setPull(Math.min(d * 0.5, 90));
    };
    const end = () => {
      const p = pullRef.current;
      pullRef.current = null;
      setPull(0);
      if (p && p.d * 0.5 >= 49) {
        setRefreshing(true);
        window.dispatchEvent(new Event('bvsv-refresh'));
        setTimeout(() => setRefreshing(false), 900);
      }
    };
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    return () => {
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
    };
  }, []);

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
        <BrandName accent="opacity-80" />
        <span
          className={`ml-auto min-w-0 truncate text-xs !text-white/85 ${admin ? 'max-[479px]:invisible' : ''}`}
        >
          {me.user.fullName}
        </span>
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
      {pull > 0 || refreshing ? (
        <div
          className="pointer-events-none flex items-center justify-center gap-2 overflow-hidden text-[12.5px] text-muted"
          style={{ height: refreshing ? 36 : pull }}
          role="status"
        >
          <Loader2 size={16} className={refreshing ? 'animate-spin' : ''} />
          {refreshing ? 'Đang làm mới…' : pull >= 49 ? 'Thả để làm mới' : 'Kéo xuống để làm mới'}
        </div>
      ) : null}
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
          // Ai cũng có nút giữa: chấm cho mình, người quản lý mục tiêu thêm chấm cho người khác.
          items.splice(
            mid,
            0,
            <button
              key="scan"
              className="fx-fab"
              aria-label="Chấm công bằng khuôn mặt"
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
