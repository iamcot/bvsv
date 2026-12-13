'use client';

import { Minus, Plus } from 'lucide-react';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { CustomerForm } from '../../../components/catalog/customer-form';
import {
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
import { SiteForm } from '../../../components/catalog/site-form';
import { PageHeader, Pill, StateNote, TableCard } from '../../../components/ui';
import { matches } from '../../../lib/text';
import { useApi } from '../../../lib/use-api';

const k = (kind: string, id: string) => `${kind}:${id}`;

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
      if (matches(`${c.name} ${c.code} ${c.taxCode ?? ''}`, q)) {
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

function Toggle({ open, onClick, hidden }: { open: boolean; onClick: () => void; hidden?: boolean }) {
  if (hidden) return <span className="inline-block w-6" />;
  return (
    <button
      type="button"
      aria-label={open ? 'Thu gọn' : 'Mở rộng'}
      className="inline-flex h-6 w-6 items-center justify-center rounded border border-line bg-white"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {open ? <Minus size={13} /> : <Plus size={13} />}
    </button>
  );
}

function Row({
  depth,
  lead,
  selectable,
  checked,
  onCheck,
  onClick,
  children,
  right,
  tone,
}: {
  depth: number;
  lead: ReactNode;
  selectable?: boolean;
  checked?: boolean;
  onCheck?: () => void;
  onClick?: () => void;
  children: ReactNode;
  right?: ReactNode;
  tone?: string;
}) {
  return (
    <div
      className={`flex items-center gap-2 border-b border-line px-3 py-2 ${onClick ? 'cursor-pointer hover:bg-brand-500/5' : ''} ${tone ?? ''}`}
      style={{ paddingLeft: 12 + depth * 28 }}
      onClick={onClick}
    >
      {selectable ? (
        <input
          type="checkbox"
          checked={!!checked}
          onChange={onCheck}
          onClick={(e) => e.stopPropagation()}
          aria-label="Chọn"
        />
      ) : null}
      {lead}
      <div className="min-w-0 flex-1">{children}</div>
      {right ? <div className="shrink-0 text-xs text-muted">{right}</div> : null}
    </div>
  );
}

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
  const tree = useApi<TreeGroup[]>('/api/customer-tree');
  const [q, setQ] = useState(useSearchParams().get('q') ?? '');
  const [dq, setDq] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<{ kind: MoveKind; ids: Set<string> } | null>(null);
  const [dialog, setDialog] = useState<
    | { t: 'customer'; customer?: TreeCustomer }
    | { t: 'site'; id: string }
    | { t: 'newSite'; customerId: string; branchId?: string }
    | { t: 'branch'; customerId: string; branch?: TreeBranch }
    | { t: 'contracts'; customerId: string; branchId?: string; title: string }
    | { t: 'staffing'; siteId: string; title: string }
    | { t: 'group'; group?: { id: string; name: string; customers: number } }
    | { t: 'move' }
    | null
  >(null);

  const groups = useMemo(() => filterTree(tree.data ?? [], dq), [tree.data, dq]);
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

  const siteRow = (s: TreeSite, depth: number) => (
    <Row
      key={s.id}
      depth={depth}
      lead={<span className="inline-block w-6" />}
      selectable={canWrite}
      checked={checked('site', s.id)}
      onCheck={() => check('site', s.id)}
      onClick={canWrite ? () => setDialog({ t: 'site', id: s.id }) : undefined}
      right={
        <span className="flex items-center gap-2">
          <span>
            {s.plannedPosts ?? '–'} vị trí · {s.plannedGuards ?? '–'} người · {s.radiusM} m
            {s.isSingleGuard ? ' · chốt lẻ' : ''}
          </span>
          <button
            className="btn !px-2 !py-0.5"
            onClick={(e) => {
              e.stopPropagation();
              setDialog({ t: 'staffing', siteId: s.id, title: s.name });
            }}
          >
            Định biên
          </button>
        </span>
      }
    >
      <div className="truncate">
        {s.name} <span className="text-xs text-muted">{s.code}</span>
        {s.isActive ? null : <Pill cls="p-idle">Ngừng</Pill>}
      </div>
      <div className="truncate text-xs text-muted">
        {s.address ?? 'Chưa có địa chỉ'} · {s.unit}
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
          canWrite && sel ? (
            <button className="btn btn-accent" onClick={() => setDialog({ t: 'move' })}>
              Di chuyển ({sel.ids.size})
            </button>
          ) : null
        }
      >
        <div>
          {groups.map((g) => {
            const gk = k('g', g.id ?? 'none');
            const body = (
              <>
                {g.customers.map((c) => {
                  const ck = k('c', c.id);
                  const nSites = c.looseSites.length + c.branches.reduce((n, b) => n + b.sites.length, 0);
                  return (
                    <div key={c.id}>
                      <Row
                        depth={1}
                        lead={
                          <Toggle
                            open={isOpen(ck)}
                            onClick={() => flip(ck)}
                            hidden={nSites === 0 && c.branches.length === 0}
                          />
                        }
                        selectable={canWrite}
                        checked={checked('customer', c.id)}
                        onCheck={() => check('customer', c.id)}
                        onClick={canWrite ? () => setDialog({ t: 'customer', customer: c }) : undefined}
                        tone={c.taxCode ? '' : 'bg-amber-50'}
                        right={
                          <span className="flex items-center gap-2">
                            <span>{nSites} mục tiêu</span>
                            <button
                              className="btn !px-2 !py-0.5"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDialog({ t: 'contracts', customerId: c.id, title: c.name });
                              }}
                            >
                              {c.contracts} hợp đồng
                            </button>
                            {canWrite ? (
                              <>
                                <button
                                  className="btn !px-2 !py-0.5"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDialog({ t: 'branch', customerId: c.id });
                                  }}
                                >
                                  + Chi nhánh
                                </button>
                                <button
                                  className="btn !px-2 !py-0.5"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDialog({ t: 'newSite', customerId: c.id });
                                  }}
                                >
                                  + Mục tiêu
                                </button>
                              </>
                            ) : null}
                          </span>
                        }
                      >
                        <span className="font-semibold">{c.name}</span>{' '}
                        {c.taxCode ? (
                          <Pill cls="p-ok">{c.taxCode}</Pill>
                        ) : (
                          <Pill cls="p-warn">Chưa có MST</Pill>
                        )}
                      </Row>
                      {isOpen(ck) ? (
                        <>
                          {c.branches.map((b) => {
                            const bk = k('b', b.id);
                            return (
                              <div key={b.id}>
                                <Row
                                  depth={2}
                                  lead={
                                    <Toggle
                                      open={isOpen(bk)}
                                      onClick={() => flip(bk)}
                                      hidden={b.sites.length === 0}
                                    />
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
                                    <span className="flex items-center gap-2">
                                      <span>{b.sites.length} mục tiêu</span>
                                      <button
                                        className="btn !px-2 !py-0.5"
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
                                        {b.contracts} hợp đồng
                                      </button>
                                      {canWrite ? (
                                        <button
                                          className="btn !px-2 !py-0.5"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setDialog({ t: 'newSite', customerId: c.id, branchId: b.id });
                                          }}
                                        >
                                          + Mục tiêu
                                        </button>
                                      ) : null}
                                    </span>
                                  }
                                >
                                  {b.name}
                                </Row>
                                {isOpen(bk) ? b.sites.map((s) => siteRow(s, 3)) : null}
                              </div>
                            );
                          })}
                          {c.looseSites.map((s) => siteRow(s, 2))}
                        </>
                      ) : null}
                    </div>
                  );
                })}
              </>
            );
            return (
              <div key={gk}>
                <Row
                  depth={0}
                  lead={<Toggle open={isOpen(gk)} onClick={() => flip(gk)} />}
                  onClick={
                    canWrite && g.id
                      ? () =>
                          setDialog({
                            t: 'group',
                            group: { id: g.id!, name: g.name!, customers: g.customers.length },
                          })
                      : undefined
                  }
                  tone="bg-brand-500/5"
                  right={`${g.customers.length} khách hàng`}
                >
                  <span className="font-bold">{g.name ?? 'Khách lẻ (chưa vào nhóm)'}</span>
                </Row>
                {isOpen(gk) ? body : null}
              </div>
            );
          })}
          {tree.data && groups.length === 0 ? (
            <div className="px-3 py-6 text-center text-muted">Không có khách hàng nào.</div>
          ) : null}
        </div>
      </TableCard>
      {dialog?.t === 'customer' ? (
        <CustomerForm customer={dialog.customer} onClose={() => setDialog(null)} onSaved={reload} />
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
