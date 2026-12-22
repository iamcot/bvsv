'use client';

import {
  Building2,
  Cake,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Ellipsis,
  FileText,
  Landmark,
  MapPin,
  Plus,
  SearchX,
  Trash2,
  Store,
  Users,
} from 'lucide-react';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { CustomerForm } from '../../../components/catalog/customer-form';
import { CustomerProfileDialog } from '../../../components/catalog/customer-profile-dialog';
import {
  DeleteNodeDialog,
  type DeleteKind,
  GroupDialog,
  MoveDialog,
  type MoveKind,
  type TreeBranch,
  type TreeCustomer,
  type TreeGroup,
  type TreeSite,
} from '../../../components/catalog/customer-tree-dialogs';
import {
  BranchDialog,
  TreeContractsDrawer,
  TreeStaffingDrawer,
} from '../../../components/catalog/customer-tree-drawers';
import { PostsDialog, SiteForm } from '../../../components/catalog/site-form';
import { PageHeader, Pill, StateNote, TableCard } from '../../../components/ui';
import { fold, matches } from '../../../lib/text';
import { sendJson, useApi } from '../../../lib/use-api';

const k = (kind: string, id: string) => `${kind}:${id}`;

/** Trạng thái xem cây (mở/đóng, tìm kiếm, vị trí cuộn, ngăn đang mở) giữ qua điều hướng để quay lại đúng chỗ. */
const VIEW_KEY = 'bvsv:customer-tree-view';
type View = { open: string[]; q: string; y: number; dialog?: unknown };
function readView(): View | null {
  try {
    const raw = typeof window === 'undefined' ? null : window.sessionStorage.getItem(VIEW_KEY);
    return raw ? (JSON.parse(raw) as View) : null;
  } catch {
    return null;
  }
}

/** Lọc cây từ cấp cao xuống: khớp nhóm giữ cả nhóm, khớp khách giữ cả khách, khớp chi nhánh giữ cả chi nhánh, rồi mới tới mục tiêu. */
function filterTree(groups: TreeGroup[], q: string): TreeGroup[] {
  if (!q.trim()) return groups;
  const siteHit = (s: TreeSite) => matches(`${s.name} ${s.code} ${s.address ?? ''}`, q);
  const out: TreeGroup[] = [];
  for (const g of groups) {
    if (g.name && matches(g.name, q)) {
      out.push(g);
      continue;
    }
    const customers: TreeCustomer[] = [];
    for (const c of g.customers) {
      if (matches(`${c.name} ${c.shortName ?? ''} ${c.code} ${c.taxCode ?? ''}`, q)) {
        customers.push(c);
        continue;
      }
      const branches: TreeBranch[] = [];
      for (const b of c.branches) {
        if (matches(`${b.name} ${b.code}`, q)) branches.push(b);
        else {
          const sites = b.sites.filter(siteHit);
          if (sites.length) branches.push({ ...b, sites });
        }
      }
      const looseSites = c.looseSites.filter(siteHit);
      if (branches.length || looseSites.length) customers.push({ ...c, branches, looseSites });
    }
    if (customers.length) out.push({ ...g, customers });
  }
  return out;
}

type TreeOrg = { id: string; code: string; name: string; groups: TreeGroup[] };

/** Gom cây Nhóm > Khách > Mục tiêu thành Chi nhánh phụ trách > Nhóm > Khách > Mục tiêu theo `unitId` của mục tiêu.
 *  Khách có mục tiêu ở nhiều đơn vị xuất hiện ở từng đơn vị, chỉ kèm mục tiêu của đơn vị đó; khách chưa có mục tiêu vào mục "Chưa có mục tiêu". */
function buildOrgs(groups: TreeGroup[]): TreeOrg[] {
  const orgs = new Map<string, TreeOrg & { sort: string }>();
  const put = (id: string, code: string, name: string, g: TreeGroup, c: TreeCustomer) => {
    const o = orgs.get(id) ?? orgs.set(id, { id, code, name, groups: [], sort: code }).get(id)!;
    const og = o.groups.find((x) => x.id === g.id) ?? o.groups[o.groups.push({ ...g, customers: [] }) - 1]!;
    og.customers.push(c);
  };
  for (const g of groups) {
    if (g.customers.length === 0) {
      // Nhóm trống vẫn hiện (để xóa/sửa) ở mục "Chưa có mục tiêu".
      const o =
        orgs.get('none') ??
        orgs
          .set('none', { id: 'none', code: '~', name: 'Chưa có mục tiêu', groups: [], sort: '~' })
          .get('none')!;
      o.groups.push({ ...g, customers: [] });
    }
    for (const c of g.customers) {
      const units = new Map<string, { code: string; name: string }>();
      const note = (s: TreeSite) => units.set(s.unitId, { code: s.unitCode, name: s.unit });
      c.looseSites.forEach(note);
      c.branches.forEach((b) => b.sites.forEach(note));
      if (units.size === 0) put('none', '~', 'Chưa có mục tiêu', g, c);
      for (const [id, u] of units) {
        put(id, u.code, u.name, g, {
          ...c,
          looseSites: c.looseSites.filter((s) => s.unitId === id),
          branches: c.branches
            .map((b) => ({ ...b, sites: b.sites.filter((s) => s.unitId === id) }))
            .filter((b) => b.sites.length > 0 || units.size === 1),
        });
      }
    }
  }
  return [...orgs.values()].sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
}

/** Lọc theo chi nhánh phụ trách trước, rồi xuống nhóm, khách, mục tiêu như `filterTree`. */
function filterOrgs(orgs: TreeOrg[], q: string): TreeOrg[] {
  if (!q.trim()) return orgs;
  const out: TreeOrg[] = [];
  for (const o of orgs) {
    if (matches(`${o.code} ${o.name}`, q)) out.push(o);
    else {
      const groups = filterTree(o.groups, q);
      if (groups.length) out.push({ ...o, groups });
    }
  }
  return out;
}

/** Dòng nhóm và dòng khách dính mép trên khi cuộn: nhóm dưới thanh header (56px), khách dưới dòng nhóm. */
const STICKY_TOP = 56;
const GROUP_H = 56;
/** Cột checkbox cố định bên trái; cây thụt lề tính từ sau cột này. Trên điện thoại thụt ít hơn để tên còn chỗ. */
const TREE_VARS = '[--tree-base:32px] [--tree-indent:16px] md:[--tree-base:44px] md:[--tree-indent:28px]';
/** Vị trí ngang của cấp `level` trong cây, cộng thêm `px`. */
const at = (level: number, px = 0) => `calc(var(--tree-base) + var(--tree-indent) * ${level} + ${px}px)`;
/** Màu đường nối theo cấp cha: nhìn rail biết đang ở nhánh của cấp nào. */
const RAIL = ['border-brand-500/45', 'border-brand-500/30', 'border-emerald-500/35', 'border-slate-400/40'];

function Toggle({ open, onClick, hidden }: { open: boolean; onClick: () => void; hidden?: boolean }) {
  if (hidden) return <span className="inline-block h-6 w-6 shrink-0" />;
  return (
    <button
      type="button"
      aria-label={open ? 'Thu gọn' : 'Mở rộng'}
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted transition hover:bg-brand-500/10 hover:text-brand-600"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <ChevronRight size={16} className={`transition-transform duration-150 ${open ? 'rotate-90' : ''}`} />
    </button>
  );
}

/** Ô biểu tượng của từng cấp: màu nhấn khác nhau để nhìn là biết đang ở cấp nào. */
function Badge({ level, children }: { level: 0 | 1 | 2 | 3; children: ReactNode }) {
  const cls = [
    'bg-brand-500 text-white shadow-sm',
    'bg-brand-500/10 text-brand-600',
    'bg-emerald-500/10 text-emerald-600',
    'bg-slate-500/10 text-slate-500',
  ][level];
  return (
    <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${cls}`}>
      {children}
    </span>
  );
}

/** Chip số liệu nhỏ (số mục tiêu, vị trí...). */
function Chip({ icon, children, tone }: { icon?: ReactNode; children: ReactNode; tone?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${tone ?? 'bg-slate-500/10 text-muted'}`}
    >
      {icon}
      {children}
    </span>
  );
}

/** Tên dạng "Ngân hàng X - Chi nhánh Y": phần phân biệt (Y) lên đầu, phần chung (X) nhỏ và mờ bên dưới, để dò danh sách dễ hơn. */
function splitName(name: string): { main: string; sub: string | null } {
  const i = name.lastIndexOf(' - ');
  if (i <= 0 || i + 3 >= name.length) return { main: name, sub: null };
  return { main: name.slice(i + 3).trim(), sub: name.slice(0, i).trim() };
}

/** Tên hiển thị của khách: tên ngắn nếu có, không thì tách từ tên đầy đủ; `sub` là tên đầy đủ (hoặc phần chung). */
function customerLabel(c: { name: string; shortName: string | null }): { main: string; sub: string | null } {
  if (c.shortName?.trim()) return { main: c.shortName.trim(), sub: c.name };
  return splitName(c.name);
}

/** Bỏ hậu tố trùng tên khách ("… - CHI NHÁNH ĐÔNG SÀI GÒN") khỏi tên mục tiêu/chi nhánh nằm dưới khách đó. */
function stripSuffix(name: string, short: string | null): string {
  const sh = short?.trim();
  if (!sh) return name;
  const tail = ` - ${fold(sh)}`;
  const f = fold(name);
  if (f.length !== name.length || !f.endsWith(tail)) return name;
  return name.slice(0, name.length - tail.length).trim() || name;
}

function Hit({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const i = fold(text).indexOf(fold(q));
  if (i < 0 || fold(text).length !== text.length) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded bg-amber-200/70 px-0.5 text-inherit">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

function Row({
  depth,
  trail = [],
  lead,
  icon,
  selectable,
  checked,
  onCheck,
  onClick,
  children,
  right,
  tone,
}: {
  depth: 0 | 1 | 2 | 3 | 4;
  /** trail[i]: nút tổ tiên cấp i+1 (hoặc chính dòng này nếu i = depth-1) còn anh em phía sau. */
  trail?: boolean[];
  lead: ReactNode;
  icon?: ReactNode;
  selectable?: boolean;
  checked?: boolean;
  onCheck?: () => void;
  onClick?: () => void;
  children: ReactNode;
  right?: ReactNode;
  tone?: string;
}) {
  const base = ['sticky z-20 bg-surface', 'sticky z-10 bg-surface py-3', 'py-2.5', 'py-2.5', 'py-2'][depth];
  return (
    <div
      className={`group relative flex items-center gap-1.5 md:gap-2.5 ${depth <= 1 ? 'shadow-[0_1px_0_rgba(15,23,42,0.05)]' : ''} border-b border-slate-200/40 pr-2 md:pr-4 transition-colors ${base} ${onClick ? 'cursor-pointer hover:bg-surface2' : ''} ${checked ? '!bg-brand-500/10' : ''} ${tone ?? ''}`}
      style={{
        paddingLeft: at(depth),
        ...(depth === 0
          ? { top: STICKY_TOP, height: GROUP_H }
          : depth === 1
            ? { top: STICKY_TOP + GROUP_H }
            : {}),
      }}
      onClick={onClick}
    >
      {depth === 0 ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-brand-500/[0.12] via-brand-500/[0.04] to-transparent"
        />
      ) : null}
      {Array.from({ length: depth }, (_, i) => {
        const own = i === depth - 1;
        // Rail của cột i chạy suốt chiều cao nếu nút tổ tiên ở cấp i+1 còn anh em phía sau; nút cuối nhánh chỉ nối tới khuỷu.
        const full = trail[i] ?? false;
        return (
          <span
            key={i}
            aria-hidden
            className={`pointer-events-none absolute top-0 border-l ${RAIL[i]} ${own && !full ? 'bottom-1/2' : 'bottom-0'}`}
            style={{ left: at(i, 12) }}
          />
        );
      })}
      {depth > 0 ? (
        <span
          aria-hidden
          className={`pointer-events-none absolute top-1/2 border-t ${RAIL[depth - 1]}`}
          style={{ left: at(depth - 1, 12), width: 'calc(var(--tree-indent) - 12px)' }}
        />
      ) : null}
      {selectable ? (
        <input
          type="checkbox"
          className="absolute left-2 top-1/2 -translate-y-1/2 md:left-3.5"
          checked={!!checked}
          onChange={onCheck}
          onClick={(e) => e.stopPropagation()}
          aria-label="Chọn"
        />
      ) : null}
      {lead}
      {icon}
      {/* Điện thoại: số liệu và nút xuống dòng dưới tên (trừ dòng đơn vị cao cố định). */}
      <div
        className={`flex min-w-0 flex-1 ${depth === 0 ? 'items-center gap-2' : 'flex-col gap-1 md:flex-row md:items-center md:gap-2.5'}`}
      >
        <div className="min-w-0 break-words md:flex-1">{children}</div>
        {right ? (
          <div
            className={`flex items-center gap-1.5 text-xs text-muted md:gap-2 ${depth === 0 ? 'ml-auto shrink-0' : 'flex-wrap md:shrink-0 md:flex-nowrap'}`}
          >
            {right}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Nút thao tác: máy tính chỉ hiện khi rê chuột vào dòng; điện thoại mở bằng nút “⋯” để cây gọn mắt. */
function Actions({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`${MINI} md:!hidden`}
        aria-label="Thao tác khác"
        aria-expanded={shown}
        onClick={(e) => {
          e.stopPropagation();
          setShown((v) => !v);
        }}
      >
        <Ellipsis size={14} />
      </button>
      <span
        className={`${shown ? 'flex basis-full flex-wrap' : 'hidden'} items-center gap-1.5 transition-opacity focus-within:opacity-100 group-hover:opacity-100 md:flex md:basis-auto md:flex-nowrap md:opacity-0`}
      >
        {children}
      </span>
    </>
  );
}

const MINI =
  'btn !h-7 !px-2.5 !text-xs !border-transparent !bg-slate-500/[0.07] !shadow-none hover:!bg-brand-500/15';
const DEL =
  'btn !h-7 !px-2 !text-xs !border-transparent !bg-transparent !shadow-none !text-red-500 hover:!bg-red-500/10';

/** Cây Nhóm khách hàng > Khách hàng (MST, ký hợp đồng) > Chi nhánh > Mục tiêu, quản lý một chỗ. */
export default function CustomerTreePage() {
  return (
    <Suspense>
      <CustomerTreeInner />
    </Suspense>
  );
}

function CustomerTreeInner() {
  const { can } = useAuth();
  const canWrite = can('sites.write');
  const isAdmin = can('*');
  const tree = useApi<TreeGroup[]>('/api/customer-tree');
  const [q, setQ] = useState(useSearchParams().get('q') ?? '');
  const [dq, setDq] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const [delErr, setDelErr] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<{ kind: MoveKind; ids: Set<string> } | null>(null);
  const [dialog, setDialog] = useState<
    | { t: 'customer'; customer?: TreeCustomer; groupId?: string | null }
    | { t: 'site'; id: string }
    | { t: 'newSite'; customerId: string; branchId?: string }
    | { t: 'branch'; customerId: string; branch?: TreeBranch }
    | { t: 'contracts'; customerId: string; branchId?: string; title: string }
    | { t: 'staffing'; siteId: string; title: string }
    | { t: 'profile'; customerId: string; title: string }
    | { t: 'posts'; siteId: string; title: string }
    | { t: 'group'; group?: { id: string; name: string; shortCode?: string | null; customers: number } }
    | { t: 'move' }
    | { t: 'deleteNode'; kind: DeleteKind; id: string; name: string }
    | null
  >(null);

  const seeded = useRef(false);
  const restored = useRef<View | null>(null);
  const yRef = useRef(0);
  const scrolled = useRef(false);
  // Quay lại từ trang khác: khôi phục mở/đóng, tìm kiếm, ngăn đang mở (cuộn khôi phục sau khi có dữ liệu).
  useEffect(() => {
    const v = readView();
    if (!v) return;
    restored.current = v;
    yRef.current = v.y;
    seeded.current = true;
    setOpen(new Set(v.open));
    if (v.q) setQ(v.q);
    if (v.dialog) setDialog(v.dialog as never);
  }, []);
  useEffect(() => {
    const onScroll = () => {
      yRef.current = window.scrollY;
      try {
        const v = readView();
        if (v) window.sessionStorage.setItem(VIEW_KEY, JSON.stringify({ ...v, y: yRef.current }));
      } catch {
        /* bộ nhớ phiên đầy: bỏ qua */
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    const keep = dialog && (dialog.t === 'contracts' || dialog.t === 'staffing') ? dialog : undefined;
    try {
      window.sessionStorage.setItem(
        VIEW_KEY,
        JSON.stringify({ open: [...open], q, y: yRef.current, dialog: keep } satisfies View),
      );
    } catch {
      /* bộ nhớ phiên đầy: bỏ qua */
    }
  }, [open, q, dialog]);
  useEffect(() => {
    if (!tree.data || scrolled.current) return;
    scrolled.current = true;
    const y = restored.current?.y;
    if (y) requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
  }, [tree.data]);
  useEffect(() => {
    if (seeded.current || !tree.data) return;
    seeded.current = true;
    setOpen(
      new Set(
        buildOrgs(tree.data).flatMap((o) => [
          k('o', o.id),
          ...o.groups.map((g) => k('g', `${o.id}|${g.id ?? 'none'}`)),
        ]),
      ),
    );
  }, [tree.data]);

  const orgs = useMemo(() => filterOrgs(buildOrgs(tree.data ?? []), dq), [tree.data, dq]);
  const searching = dq !== '';
  const isOpen = (key: string) => searching || open.has(key);
  const flip = (key: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  const checked = (kind: MoveKind, id: string) => sel?.kind === kind && sel.ids.has(id);
  const check = (kind: MoveKind, id: string) =>
    setSel((s) => {
      const ids = s && s.kind === kind ? new Set(s.ids) : new Set<string>();
      if (ids.has(id)) ids.delete(id);
      else ids.add(id);
      return ids.size ? { kind, ids } : null;
    });
  const reload = () => {
    setDialog(null);
    setSel(null);
    tree.reload();
  };
  const total = (tree.data ?? []).reduce((n, g) => n + g.customers.length, 0);

  async function remove(url: string, what: string) {
    if (!window.confirm(`Xóa ${what}? Không hoàn tác được.`)) return;
    const err = await sendJson('DELETE', url);
    setDelErr(err ?? '');
    if (!err) reload();
  }
  const trash = (show: boolean | undefined, url: string, what: string) =>
    canWrite && show ? (
      <button
        className={DEL}
        title="Xóa"
        aria-label="Xóa"
        onClick={(e) => {
          e.stopPropagation();
          void remove(url, what);
        }}
      >
        <Trash2 size={14} />
      </button>
    ) : null;
  /** Admin: xóa node kèm dữ liệu con (khi nút xóa thường không dùng được vì node còn con/hợp đồng). */
  const nodeTrash = (show: boolean | undefined, kind: DeleteKind, id: string, name: string) =>
    isAdmin && !show ? (
      <button
        className={DEL}
        title="Xóa cả dữ liệu liên quan"
        aria-label="Xóa cả dữ liệu liên quan"
        onClick={(e) => {
          e.stopPropagation();
          setDialog({ t: 'deleteNode', kind, id, name });
        }}
      >
        <Trash2 size={14} />
        <span className="ml-0.5 text-[11px]">Xóa hết</span>
      </button>
    ) : null;
  const allKeys = useMemo(() => {
    const keys: string[] = [];
    for (const o of buildOrgs(tree.data ?? [])) {
      keys.push(k('o', o.id));
      for (const g of o.groups) {
        keys.push(k('g', `${o.id}|${g.id ?? 'none'}`));
        for (const c of g.customers) {
          keys.push(k('c', `${o.id}|${c.id}`));
          for (const b of c.branches) keys.push(k('b', `${o.id}|${b.id}`));
        }
      }
    }
    return keys;
  }, [tree.data]);
  const allOpen = allKeys.length > 0 && allKeys.every((x) => open.has(x));
  const nSitesTotal = (tree.data ?? []).reduce(
    (n, g) =>
      n +
      g.customers.reduce(
        (m, c) => m + c.looseSites.length + c.branches.reduce((x, b) => x + b.sites.length, 0),
        0,
      ),
    0,
  );

  const siteRow = (s: TreeSite, depth: 3 | 4, short: string | null, trail: boolean[]) => (
    <Row
      key={s.id}
      depth={depth}
      trail={trail}
      lead={<span className="inline-block h-6 w-6 shrink-0" />}
      icon={
        <Badge level={3}>
          <MapPin size={15} />
        </Badge>
      }
      selectable={canWrite}
      checked={checked('site', s.id)}
      onCheck={() => check('site', s.id)}
      onClick={canWrite ? () => setDialog({ t: 'site', id: s.id }) : undefined}
      right={
        <>
          <Chip icon={<Users size={12} />}>
            {s.plannedPosts ?? '–'} vị trí · {s.plannedGuards ?? '–'} người
          </Chip>
          <span className="hidden md:inline-flex">
            <Chip>{s.radiusM} m</Chip>
          </span>
          {s.isSingleGuard ? <Chip tone="bg-amber-500/15 text-amber-700">Chốt lẻ</Chip> : null}
          <Actions>
            <button
              className={MINI}
              onClick={(e) => {
                e.stopPropagation();
                setDialog({ t: 'staffing', siteId: s.id, title: s.name });
              }}
            >
              Định biên
            </button>
            {trash(s.canDelete, `/api/sites/${s.id}`, `mục tiêu “${s.name}”`)}
            {nodeTrash(s.canDelete, 'site', s.id, s.name)}
          </Actions>
        </>
      }
    >
      <div className="truncate text-[13.5px]">
        <Hit text={stripSuffix(s.name, short)} q={dq} />{' '}
        <span className="font-mono text-xs text-faint">{s.code}</span>
        {s.isActive ? null : <Pill cls="p-idle">Ngừng</Pill>}
      </div>
      <div className="truncate text-xs text-muted">
        <Hit text={s.address ?? 'Chưa có địa chỉ'} q={dq} /> · {s.unit}
      </div>
    </Row>
  );

  return (
    <>
      <PageHeader
        title="Khách hàng"
        sub="Nhóm khách hàng › Khách hàng (có MST, ký hợp đồng) › Chi nhánh › Mục tiêu bảo vệ. Bấm một dòng để xem hoặc sửa."
        actions={
          canWrite ? (
            <div className="flex gap-2">
              <button className="btn" onClick={() => setDialog({ t: 'group' })}>
                <Plus size={15} /> Thêm nhóm
              </button>
              <button className="btn btn-accent" onClick={() => setDialog({ t: 'customer' })}>
                <Plus size={15} /> Thêm khách hàng
              </button>
            </div>
          ) : null
        }
      />
      <StateNote loading={tree.loading && !tree.data} error={tree.error} />
      <TableCard
        title="Cây khách hàng"
        count={total}
        search={q}
        onSearch={setQ}
        searchPlaceholder="Tìm theo tên khách hàng, chi nhánh, mục tiêu hoặc địa chỉ…"
        extra={
          <span className="flex items-center gap-2">
            <span className="hidden text-xs text-muted md:inline">{nSitesTotal} mục tiêu</span>
            <button
              className="btn"
              disabled={searching || allKeys.length === 0}
              onClick={() => setOpen(allOpen ? new Set() : new Set(allKeys))}
            >
              {allOpen ? <ChevronsDownUp size={15} /> : <ChevronsUpDown size={15} />}
              {allOpen ? 'Thu gọn hết' : 'Mở hết'}
            </button>
            {canWrite && sel ? (
              <button className="btn btn-accent" onClick={() => setDialog({ t: 'move' })}>
                Di chuyển ({sel.ids.size})
              </button>
            ) : null}
          </span>
        }
      >
        {delErr ? (
          <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-600">{delErr}</div>
        ) : null}
        <div className={TREE_VARS}>
          {orgs.map((o) => {
            const ok = k('o', o.id);
            const groupRows = o.groups.map((g, gi) => {
              const hnG = gi < o.groups.length - 1;
              const gk = k('g', `${o.id}|${g.id ?? 'none'}`);
              const body = g.customers.map((c, ci) => {
                const hnC = ci < g.customers.length - 1;
                const nKids = c.branches.length + c.looseSites.length;
                const ck = k('c', `${o.id}|${c.id}`);
                const nSites = c.looseSites.length + c.branches.reduce((n, b) => n + b.sites.length, 0);
                return (
                  <div key={c.id}>
                    <Row
                      depth={2}
                      trail={[hnG, hnC]}
                      lead={
                        <Toggle
                          open={isOpen(ck)}
                          onClick={() => flip(ck)}
                          hidden={nSites === 0 && c.branches.length === 0}
                        />
                      }
                      icon={
                        <Badge level={1}>
                          <Building2 size={16} />
                        </Badge>
                      }
                      selectable={canWrite}
                      checked={checked('customer', c.id)}
                      onCheck={() => check('customer', c.id)}
                      onClick={
                        canWrite ? () => setDialog({ t: 'customer', customer: c, groupId: g.id }) : undefined
                      }
                      tone={c.taxCode ? '' : '!bg-amber-50'}
                      right={
                        <>
                          <Chip icon={<MapPin size={12} />}>{nSites} mục tiêu</Chip>
                          <button
                            className={`${MINI} ${c.contracts ? '' : 'opacity-60'}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDialog({ t: 'contracts', customerId: c.id, title: c.name });
                            }}
                          >
                            <FileText size={13} /> {c.contracts} hợp đồng
                          </button>
                          <button
                            className={MINI}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDialog({ t: 'profile', customerId: c.id, title: c.name });
                            }}
                          >
                            <Cake size={13} /> Hồ sơ
                          </button>
                          {canWrite ? (
                            <Actions>
                              {trash(c.canDelete, `/api/customers/${c.id}`, `khách hàng “${c.name}”`)}
                              {nodeTrash(c.canDelete, 'customer', c.id, customerLabel(c).main)}
                              <button
                                className={MINI}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDialog({ t: 'branch', customerId: c.id });
                                }}
                              >
                                + Chi nhánh
                              </button>
                              <button
                                className={MINI}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDialog({ t: 'newSite', customerId: c.id });
                                }}
                              >
                                + Mục tiêu
                              </button>
                            </Actions>
                          ) : null}
                        </>
                      }
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-semibold">
                          <Hit text={customerLabel(c).main} q={dq} />
                        </span>
                        {c.taxCode ? (
                          <Pill cls="p-ok">{c.taxCode}</Pill>
                        ) : (
                          <Pill cls="p-warn">Chưa có MST</Pill>
                        )}
                      </div>
                      {customerLabel(c).sub ? (
                        <div className="truncate text-xs text-muted">
                          <Hit text={customerLabel(c).sub!} q={dq} />
                        </div>
                      ) : null}
                    </Row>
                    {isOpen(ck) ? (
                      <>
                        {c.branches.map((b, bi) => {
                          const bk = k('b', `${o.id}|${b.id}`);
                          return (
                            <div key={b.id}>
                              <Row
                                depth={3}
                                trail={[hnG, hnC, bi < nKids - 1]}
                                lead={
                                  <Toggle
                                    open={isOpen(bk)}
                                    onClick={() => flip(bk)}
                                    hidden={b.sites.length === 0}
                                  />
                                }
                                icon={
                                  <Badge level={2}>
                                    <Store size={15} />
                                  </Badge>
                                }
                                selectable={canWrite}
                                checked={checked('branch', b.id)}
                                onCheck={() => check('branch', b.id)}
                                onClick={
                                  canWrite
                                    ? () => setDialog({ t: 'branch', customerId: c.id, branch: b })
                                    : undefined
                                }
                                right={
                                  <>
                                    <Chip icon={<MapPin size={12} />}>{b.sites.length} mục tiêu</Chip>
                                    <button
                                      className={`${MINI} ${b.contracts ? '' : 'opacity-60'}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setDialog({
                                          t: 'contracts',
                                          customerId: c.id,
                                          branchId: b.id,
                                          title: b.name,
                                        });
                                      }}
                                    >
                                      <FileText size={13} /> {b.contracts} hợp đồng
                                    </button>
                                    {canWrite ? (
                                      <Actions>
                                        {trash(
                                          b.canDelete,
                                          `/api/customer-tree/branches/${b.id}`,
                                          `chi nhánh “${b.name}”`,
                                        )}
                                        {nodeTrash(b.canDelete, 'branch', b.id, b.name)}
                                        <button
                                          className={MINI}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setDialog({ t: 'newSite', customerId: c.id, branchId: b.id });
                                          }}
                                        >
                                          + Mục tiêu
                                        </button>
                                      </Actions>
                                    ) : null}
                                  </>
                                }
                              >
                                <span className="font-medium">
                                  <Hit text={stripSuffix(b.name, c.shortName)} q={dq} />
                                </span>
                              </Row>
                              {isOpen(bk)
                                ? b.sites.map((s, si) =>
                                    siteRow(s, 4, c.shortName, [
                                      hnG,
                                      hnC,
                                      bi < nKids - 1,
                                      si < b.sites.length - 1,
                                    ]),
                                  )
                                : null}
                            </div>
                          );
                        })}
                        {c.looseSites.map((s, j) =>
                          siteRow(s, 3, c.shortName, [hnG, hnC, c.branches.length + j < nKids - 1]),
                        )}
                      </>
                    ) : null}
                  </div>
                );
              });
              return (
                <div key={gk}>
                  <Row
                    depth={1}
                    trail={[hnG]}
                    lead={<Toggle open={isOpen(gk)} onClick={() => flip(gk)} />}
                    icon={
                      <Badge level={1}>
                        <Landmark size={16} />
                      </Badge>
                    }
                    onClick={
                      canWrite && g.id
                        ? () =>
                            setDialog({
                              t: 'group',
                              group: {
                                id: g.id!,
                                name: g.name!,
                                shortCode: g.shortCode,
                                customers: g.customers.length,
                              },
                            })
                        : undefined
                    }
                    right={
                      <>
                        <Chip tone="bg-brand-500/10 text-brand-600">{g.customers.length} khách hàng</Chip>
                        {g.id && canWrite && (g.customers.length === 0 || isAdmin) ? (
                          <Actions>
                            {g.customers.length === 0
                              ? trash(true, `/api/customer-groups/${g.id}`, `nhóm “${g.name}”`)
                              : nodeTrash(false, 'group', g.id, g.name!)}
                          </Actions>
                        ) : null}
                      </>
                    }
                  >
                    <span className="text-[15px] font-bold tracking-tight">
                      {g.name ?? 'Khách lẻ (chưa vào nhóm)'}
                    </span>
                  </Row>
                  {isOpen(gk) ? body : null}
                </div>
              );
            });
            return (
              <div key={ok}>
                <Row
                  depth={0}
                  lead={<Toggle open={isOpen(ok)} onClick={() => flip(ok)} />}
                  icon={
                    <Badge level={0}>
                      <Building2 size={16} />
                    </Badge>
                  }
                  right={
                    <Chip tone="bg-brand-500/10 text-brand-600">
                      {o.groups.reduce((n, g) => n + g.customers.length, 0)} khách hàng
                    </Chip>
                  }
                >
                  <span className="text-[15px] font-bold tracking-tight">
                    <Hit text={o.id === 'none' ? o.name : `${o.code} – ${o.name.toUpperCase()}`} q={dq} />
                  </span>
                </Row>
                {isOpen(ok) ? groupRows : null}
              </div>
            );
          })}
          {tree.data && orgs.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-3 py-14 text-center text-muted">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-500/10 text-brand-600">
                <SearchX size={22} />
              </span>
              <div className="font-medium text-ink-text">
                {searching ? `Không thấy kết quả cho “${dq}”` : 'Chưa có khách hàng nào'}
              </div>
              <div className="text-xs">
                {searching
                  ? 'Thử tên ngắn hơn, MST, mã mục tiêu hoặc một phần địa chỉ.'
                  : canWrite
                    ? 'Bấm “Thêm khách hàng” để bắt đầu.'
                    : ''}
              </div>
            </div>
          ) : null}
        </div>
      </TableCard>
      {dialog?.t === 'customer' ? (
        <CustomerForm
          customer={dialog.customer}
          groupId={dialog.groupId}
          onClose={() => setDialog(null)}
          onSaved={reload}
        />
      ) : null}
      {dialog?.t === 'site' ? (
        <SiteForm siteId={dialog.id} onClose={() => setDialog(null)} onSaved={reload} />
      ) : null}
      {dialog?.t === 'newSite' ? (
        <SiteForm
          customerId={dialog.customerId}
          customerBranchId={dialog.branchId}
          onClose={() => setDialog(null)}
          onSaved={reload}
        />
      ) : null}
      {dialog?.t === 'branch' ? (
        <BranchDialog
          customerId={dialog.customerId}
          branch={dialog.branch}
          onClose={() => setDialog(null)}
          onSaved={reload}
        />
      ) : null}
      {dialog?.t === 'profile' ? (
        <CustomerProfileDialog
          customer={{ id: dialog.customerId, name: dialog.title }}
          canWrite={canWrite}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.t === 'contracts' ? (
        <TreeContractsDrawer
          customerId={dialog.customerId}
          branchId={dialog.branchId}
          title={dialog.title}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.t === 'staffing' ? (
        <TreeStaffingDrawer siteId={dialog.siteId} title={dialog.title} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.t === 'posts' ? (
        <PostsDialog
          siteId={dialog.siteId}
          siteName={dialog.title}
          onClose={() => {
            setDialog(null);
            reload();
          }}
        />
      ) : null}
      {dialog?.t === 'deleteNode' ? (
        <DeleteNodeDialog
          kind={dialog.kind}
          id={dialog.id}
          name={dialog.name}
          onClose={() => setDialog(null)}
          onSaved={reload}
        />
      ) : null}
      {dialog?.t === 'group' ? (
        <GroupDialog group={dialog.group} onClose={() => setDialog(null)} onSaved={reload} />
      ) : null}
      {dialog?.t === 'move' && sel ? (
        <MoveDialog
          kind={sel.kind}
          ids={[...sel.ids]}
          groups={tree.data ?? []}
          onClose={() => setDialog(null)}
          onSaved={reload}
        />
      ) : null}
    </>
  );
}
