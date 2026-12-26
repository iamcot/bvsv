'use client';

import {
  ArrowLeftOutlined,
  KeyOutlined,
  LogoutOutlined,
  MenuOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { BadgeNote, BadgesContext, type BadgeTone, type MenuBadge } from './badges';
import { DragScroll } from './drag-scroll';
import { Avatar, Badge, Breadcrumb, Button, Drawer, Dropdown, Layout, Menu, type MenuProps } from 'antd';
import { ClipboardCheck, Radio, TriangleAlert, Users } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { safeFrom } from '../lib/return-to';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { BrandName } from './brand-name';
import { Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CommandPalette } from './command-palette';
import { ThemeToggle } from './theme-toggle';
import { useApi } from '../lib/use-api';
import { useAuth } from './auth-provider';
import { NotificationBell } from './notification-bell';
import { WorkUnitPicker, useWorkUnit } from './work-unit';
import { MOBILE_TABS, NAV } from '../lib/nav';

const TAB_ICONS = [Radio, TriangleAlert, ClipboardCheck, Users];
const groupLabel = (t: string) => t.replace(/^\d+[a-z]?\.\s*/, '');

/** Trong các mục cùng `href`, chọn mục có `query` khớp thanh địa chỉ; không khớp thì mục đầu tiên. */
function activeItemIndex(
  items: { href: string; query?: string }[],
  href: string | undefined,
  search: { get(k: string): string | null } | null,
): number {
  const same = items.map((it, i) => ({ it, i })).filter((x) => x.it.href === href);
  const hit = same.find(({ it }) => {
    if (!it.query) return false;
    const [k, v] = it.query.split('=') as [string, string];
    return search?.get(k) === v;
  });
  return (hit ?? same[0])?.i ?? -1;
}

/** Mục menu đang chọn = href dài nhất khớp đầu đường dẫn. */
function activeHref(pathname: string): string | undefined {
  let best: string | undefined;
  for (const g of NAV)
    for (const it of g.items)
      if (
        (pathname === it.href || pathname.startsWith(it.href + '/')) &&
        (!best || it.href.length > best.length)
      )
        best = it.href;
  return best;
}

const TONE_COLOR: Record<BadgeTone, string> = { red: '#ff4d4f', orange: '#fa8c16', gray: '#8c8c8c' };
const itemBadge = (badges: Record<string, MenuBadge>, it: { href: string; query?: string }) =>
  badges[it.query ? `${it.href}?${it.query}` : it.href];

function SideMenu({ badges, onNavigate }: { badges: Record<string, MenuBadge>; onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const search = useSearchParams();
  const active = activeHref(pathname);
  const activeGroup = NAV.find((g) => g.items.some((i) => i.href === active))?.title;
  // Khóa menu = nhóm + số thứ tự + đường dẫn. Nhiều mục cùng trang phân biệt bằng `query`: mục khớp query hiện tại sáng.
  const activeIdx = activeItemIndex(NAV.find((g) => g.title === activeGroup)?.items ?? [], active, search);
  const activeKey =
    activeGroup && active && activeIdx >= 0 ? `${activeGroup}::${activeIdx}::${active}` : undefined;
  const [open, setOpen] = useState<string[]>(activeGroup ? [activeGroup] : []);
  useEffect(() => {
    if (activeGroup) setOpen((o) => (o.includes(activeGroup) ? o : [...o, activeGroup]));
  }, [activeGroup]);
  // Nhóm cha: tổng số việc, màu theo mức gấp nhất trong nhóm (mục trùng trang đếm một lần).
  const groupBadge = (g: (typeof NAV)[number]): { count: number; tone: BadgeTone } => {
    const seen = new Set<string>();
    let count = 0;
    let tone: BadgeTone = 'gray';
    for (const it of g.items) {
      const b = itemBadge(badges, it);
      const k = it.query ? `${it.href}?${it.query}` : it.href;
      if (!b?.count || seen.has(k)) continue;
      seen.add(k);
      count += b.count;
      if (b.tone === 'red' || (b.tone === 'orange' && tone === 'gray')) tone = b.tone;
    }
    return { count, tone };
  };
  const items: MenuProps['items'] = NAV.map((g) => ({
    key: g.title,
    label: (
      // pr-6: chừa chỗ cho mũi tên mở rộng (nằm tuyệt đối bên phải) để badge không bị che.
      <span className="flex items-center justify-between gap-2 pr-6">
        <span className="min-w-0 flex-1 truncate">{groupLabel(g.title)}</span>
        {!open.includes(g.title) && groupBadge(g).count ? (
          <Badge count={groupBadge(g).count} color={TONE_COLOR[groupBadge(g).tone]} size="small" />
        ) : null}
      </span>
    ),
    children: g.items.map((it, idx) => ({
      key: `${g.title}::${idx}::${it.href}${it.query ? `?${it.query}` : ''}`,
      disabled: !it.ready,
      title: it.ready ? undefined : 'Chưa có, đang chờ làm',
      label: (
        <span className="flex items-center justify-between gap-2">
          <span className="min-w-0 flex-1 truncate">{it.label}</span>
          {!it.ready ? <span style={{ fontSize: 10, opacity: 0.6 }}>SẮP CÓ</span> : null}
          {itemBadge(badges, it)?.count ? (
            <span className="shrink-0">
              <Badge
                count={itemBadge(badges, it)!.count}
                color={TONE_COLOR[itemBadge(badges, it)!.tone]}
                size="small"
              />
            </span>
          ) : null}
        </span>
      ),
    })),
  }));
  return (
    <Menu
      mode="inline"
      items={items}
      selectedKeys={activeKey ? [activeKey] : []}
      openKeys={open}
      onOpenChange={setOpen}
      onClick={(e) => {
        // Mục có badge kèm bộ lọc thì mở thẳng danh sách của badge (vd. ?filter=missingContract).
        const target = e.key.split('::')[2]!;
        const q = target.includes('?') ? undefined : badges[target]?.query;
        router.push(q ? `${target}?${q}` : target);
        onNavigate?.();
      }}
      style={{ borderInlineEnd: 0 }}
    />
  );
}

function Crumbs() {
  const pathname = usePathname();
  const active = activeHref(pathname);
  const search = useSearchParams();
  const g = NAV.find((x) => x.items.some((i) => i.href === active));
  const it = g?.items[activeItemIndex(g.items, active, search)];
  const rest = active && pathname.length > active.length ? ['Chi tiết'] : [];
  if (!g || !it) return null;
  return (
    <Breadcrumb
      style={{ marginBottom: 16 }}
      items={[
        { title: <Link href="/quan-tri/tong-quan">Trang chủ</Link> },
        { title: groupLabel(g.title) },
        rest.length ? { title: <Link href={it.href}>{it.label}</Link> } : { title: it.label },
        ...rest.map((t) => ({ title: t })),
      ]}
    />
  );
}

/** Trang đích mở từ chức năng khác (có `?from=`) hiện nút quay lại đúng trang và vị trí lúc rời đi. */
function ReturnBar() {
  const pathname = usePathname();
  const search = useSearchParams();
  const from = safeFrom(search.get('from'));
  // Trang điều động tự có nút quay lại riêng.
  if (!from || pathname.startsWith('/quan-tri/dieu-dong')) return null;
  return (
    <div style={{ marginBottom: 12 }}>
      <Link href={from}>
        <Button icon={<ArrowLeftOutlined />}>Quay lại {search.get('fromLabel') || 'trang trước'}</Button>
      </Link>
    </div>
  );
}

function ShellInner({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const { me, logout, can } = useAuth();
  const { scoped } = useWorkUnit();
  // Số việc chờ xử lý hiện thành badge ở mục menu (và tổng ở nhóm cha). Mỗi mục có API đếm riêng (pageSize=1, lấy total).
  const alerts = useApi<{ total: number }>(
    can('alerts.read') ? scoped('/api/alerts?active=true&pageSize=1') : null,
  );
  const toApprove = useApi<{ total: number }>(
    can('requests.approve') ? scoped('/api/requests?view=to_approve&status=pending&pageSize=1') : null,
  );
  const intake = useApi<{ total: number }>(
    can('people.write') ? scoped('/api/people?status=pending&pageSize=1') : null,
  );
  const complaints = useApi<{ total: number }>(
    can('reports.read') ? '/api/quality/complaints?status=open&pageSize=1' : null,
  );
  const incidents = useApi<{ total: number }>(
    can('reports.read') ? '/api/quality/incidents?status=open&pageSize=1' : null,
  );
  const server = useApi<Record<string, MenuBadge>>('/api/menu-badges');
  const r0 = server.reload;
  const r1 = alerts.reload;
  const r2 = toApprove.reload;
  const r3 = intake.reload;
  const r4 = complaints.reload;
  const r5 = incidents.reload;
  useEffect(() => {
    const all = () => [r0, r1, r2, r3, r4, r5].forEach((r) => r());
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Sau mỗi thao tác ghi (nhận xử lý, đóng cảnh báo, duyệt đơn…) tải lại số đếm ngay, gộp các lần gọi sát nhau.
    const onMutated = () => {
      clearTimeout(timer);
      timer = setTimeout(all, 400);
    };
    const t = setInterval(all, 60_000);
    window.addEventListener('bvsv:mutated', onMutated);
    return () => {
      clearInterval(t);
      clearTimeout(timer);
      window.removeEventListener('bvsv:mutated', onMutated);
    };
  }, [r0, r1, r2, r3, r4, r5]);
  const badges: Record<string, MenuBadge> = useMemo(() => {
    const own = (
      n: number | undefined,
      tone: BadgeTone,
      text: string,
      extra: { query?: string; tabs?: Record<string, number> } = {},
    ): MenuBadge => ({ count: n ?? 0, tone, text, ...extra });
    return {
      '/quan-tri/canh-bao': own(alerts.data?.total, 'red', 'cảnh báo đang mở, chưa xử lý xong', {
        tabs: { active: alerts.data?.total ?? 0 },
      }),
      '/quan-tri/don-giai-trinh': own(toApprove.data?.total, 'orange', 'đơn giải trình đang chờ bạn duyệt', {
        query: 'view=to_approve&status=pending',
        tabs: { pending: toApprove.data?.total ?? 0 },
      }),
      '/quan-tri/tiep-nhan': own(intake.data?.total, 'orange', 'hồ sơ tiếp nhận đang chờ duyệt'),
      '/quan-tri/phan-anh': own(complaints.data?.total, 'orange', 'phản ánh khách hàng chưa xử lý xong', {
        query: 'status=open',
        tabs: { open: complaints.data?.total ?? 0 },
      }),
      '/quan-tri/su-co': own(incidents.data?.total, 'red', 'sự cố an ninh chưa xử lý xong', {
        query: 'status=open',
        tabs: { open: incidents.data?.total ?? 0 },
      }),
      ...(server.data ?? {}),
    };
  }, [
    alerts.data?.total,
    toApprove.data?.total,
    intake.data?.total,
    complaints.data?.total,
    incidents.data?.total,
    server.data,
  ]);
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

  const userMenu: MenuProps['items'] = [
    {
      key: 'pw',
      icon: <KeyOutlined />,
      label: 'Đổi mật khẩu',
      onClick: () => router.push('/quan-tri/doi-mat-khau'),
    },
    { key: 'out', icon: <LogoutOutlined />, label: 'Đăng xuất', onClick: () => void logout() },
  ];

  return (
    <Layout style={{ minHeight: '100dvh' }}>
      <Layout.Header
        className="gap-1 !px-2 sm:gap-3 sm:!px-4"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 30,
          display: 'flex',
          alignItems: 'center',
          height: 56,
          lineHeight: '56px',
          background: 'var(--c-surface)',
          borderBottom: '1px solid var(--c-line)',
        }}
      >
        <Button
          className="lg:!hidden"
          type="text"
          icon={<MenuOutlined />}
          aria-label="Mở menu"
          onClick={() => setOpen(true)}
        />
        <Link
          href="/quan-tri/tong-quan"
          style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'inherit' }}
        >
          <Image src="/logo.png" alt="" width={32} height={32} priority />
          <BrandName />
        </Link>
        <Button
          className="!hidden sm:!inline-flex"
          icon={<SearchOutlined />}
          onClick={() => setPalette(true)}
          style={{ marginLeft: 24, width: 320, justifyContent: 'flex-start', color: '#8c8c8c' }}
        >
          Tìm nhân sự, mục tiêu… (Ctrl K)
        </Button>
        <div className="ml-auto flex items-center gap-1 sm:gap-3">
          <div className="hidden md:block">
            <WorkUnitPicker />
          </div>
          <Button
            className="sm:!hidden"
            type="text"
            icon={<SearchOutlined />}
            aria-label="Tìm nhanh"
            onClick={() => setPalette(true)}
          />
          <Link href="/">
            <Button type="text">Chấm công</Button>
          </Link>
          <ThemeToggle />
          <NotificationBell app="admin" />
          <Dropdown menu={{ items: userMenu }} placement="bottomRight" trigger={['click']}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <Avatar style={{ background: '#1677ff' }}>{initials}</Avatar>
              <span className="hidden md:block" style={{ lineHeight: 1.2 }}>
                <b style={{ display: 'block', fontSize: 13 }}>{me.user.fullName}</b>
                <span style={{ fontSize: 11.5, opacity: 0.65 }}>{me.user.username}</span>
              </span>
            </span>
          </Dropdown>
        </div>
      </Layout.Header>
      <Layout>
        <Layout.Sider
          width={260}
          theme="light"
          className="hidden lg:block"
          style={{
            position: 'sticky',
            top: 56,
            height: 'calc(100dvh - 56px)',
            overflowY: 'auto',
            borderRight: '1px solid var(--c-split)',
            background: 'var(--c-surface)',
          }}
        >
          <SideMenu badges={badges} />
        </Layout.Sider>
        <Drawer
          placement="left"
          size={280}
          open={open}
          onClose={() => setOpen(false)}
          title="Menu"
          styles={{ body: { padding: 0 } }}
        >
          <SideMenu badges={badges} onNavigate={() => setOpen(false)} />
        </Drawer>
        <Layout.Content className="px-4 pt-4 pb-20 lg:px-6 lg:pb-6" style={{ minWidth: 0 }}>
          <div className="md:hidden [&:empty]:hidden" style={{ marginBottom: 12 }}>
            <WorkUnitPicker />
          </div>
          <ReturnBar />
          <Crumbs />
          <BadgesContext.Provider value={badges}>
            <BadgeNote />
            {children}
          </BadgesContext.Provider>
        </Layout.Content>
      </Layout>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />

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
              className={`flex flex-col items-center gap-0.5 py-2 text-xs ${on ? 'font-bold text-brand-700' : 'text-muted'}`}
            >
              <Icon size={19} />
              {t.label}
            </Link>
          );
        })}
        <button
          onClick={() => setOpen(true)}
          className="flex flex-col items-center gap-0.5 py-2 text-xs text-muted"
        >
          <MenuOutlined style={{ fontSize: 19 }} />
          Thêm
        </button>
      </nav>
    </Layout>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <DragScroll />
      <Suspense>
        <ShellInner>{children}</ShellInner>
      </Suspense>
    </>
  );
}
