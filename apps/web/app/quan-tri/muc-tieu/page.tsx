'use client';

import { useWorkUnit } from '../../../components/work-unit';
import { ArrowRightLeft, List, Pencil, Plus, QrCode, Search, ShieldCheck } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { CustomerForm } from '../../../components/catalog/customer-form';
import { DeleteButton, MoveSiteDialog } from '../../../components/catalog/site-actions';
import { SiteStandardsDialog } from '../../../components/catalog/site-standards-dialog';
import { SiteQrDialog } from '../../../components/catalog/site-qr-dialog';
import { PostsDialog, SiteForm } from '../../../components/catalog/site-form';
import { EmptyCard, PageHeader, Pill, StateNote, useActionError } from '../../../components/ui';
import { apiFetch } from '../../../lib/auth';
import { matches } from '../../../lib/text';

type Site = {
  id: string;
  code: string;
  name: string;
  address: string | null;
  plannedPosts: number | null;
  plannedGuards: number | null;
  radiusM: number;
  isSingleGuard: boolean;
  isTest?: boolean;
  guards: number;
  unit: { code: string; name: string };
};
type Customer = {
  id: string;
  code: string;
  name: string;
  branches: { name: string | null; sites: Site[] }[];
};

/** Khách hàng → chi nhánh của khách → mục tiêu. Khách là đối tượng riêng, không thuộc cây tổ chức Sao Vàng. */
export default function SitesPage() {
  return (
    <Suspense>
      <SitesInner />
    </Suspense>
  );
}

function SitesInner() {
  const params = useSearchParams();
  const { can } = useAuth();
  const canWrite = can('sites.write');
  const isAdmin = can('*');
  const [actionErr, setActionErr] = useActionError();
  const { scoped } = useWorkUnit();
  const [tick, setTick] = useState(0);
  type Dialog =
    | { t: 'customer'; customer?: { id: string; code: string; name: string } }
    | { t: 'site'; customerId?: string; siteId?: string }
    | { t: 'posts'; siteId: string; siteName: string }
    | { t: 'qr'; siteId: string; siteName: string }
    | { t: 'standards'; siteId: string; siteName: string }
    | { t: 'move'; siteId: string; siteName: string; customerId: string };
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const saved = () => {
    setDialog(null);
    setTick((t) => t + 1);
  };
  const [q, setQ] = useState(params.get('q') ?? '');
  const [singleOnly, setSingleOnly] = useState(false);
  const [data, setData] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiFetch(scoped('/api/customers'));
        if (!res.ok)
          throw new Error(
            res.status === 403 ? 'Bạn không có quyền xem khách hàng.' : 'Không tải được danh sách.',
          );
        const withSites = (await res.json()) as Customer[];
        // Khách chưa có mục tiêu không nằm trong danh sách trên: lấy thêm để còn thêm mục tiêu cho họ.
        let all = withSites;
        if (canWrite) {
          const r2 = await apiFetch('/api/customers/list?pageSize=200');
          if (r2.ok) {
            const known = new Set(withSites.map((c) => c.id));
            const extra = ((await r2.json()) as { items: { id: string; code: string; name: string }[] }).items
              .filter((c) => !known.has(c.id))
              .map((c) => ({ ...c, branches: [] }));
            all = [...withSites, ...extra];
          }
        }
        setData(all);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Không tải được danh sách.');
      } finally {
        setLoading(false);
      }
    })();
  }, [canWrite, tick, scoped]);

  const groups = useMemo(
    () =>
      data
        .map((c) => ({
          ...c,
          empty: c.branches.length === 0,
          branches: c.branches
            .map((b) => ({
              ...b,
              sites: b.sites.filter(
                (s) =>
                  (!singleOnly || s.isSingleGuard) &&
                  matches(`${c.name} ${c.code} ${b.name ?? ''} ${s.name} ${s.address ?? ''} ${s.code}`, q),
              ),
            }))
            .filter((b) => b.sites.length > 0),
        }))
        .filter(
          (c) => c.branches.length > 0 || (!singleOnly && c.empty && matches(`${c.name} ${c.code}`, q)),
        ),
    [data, q, singleOnly],
  );

  return (
    <>
      <PageHeader
        scoped
        title="Mục tiêu bảo vệ"
        sub="Nhóm theo khách hàng và chi nhánh của khách. Mục tiêu có tọa độ + bán kính chấm công; chốt lẻ (1 bảo vệ) được phép chấm hộ từ xa."
      />
      <StateNote loading={false} error={error} />
      <StateNote loading={false} error={actionErr} />

      <div className="glass mb-4 flex flex-wrap items-center gap-3 p-4 lg:p-5">
        <div className="relative min-w-[220px] flex-1">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
          <input
            className="input pl-9"
            placeholder="Tìm khách hàng, chi nhánh, mục tiêu, địa chỉ…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 text-[14px]">
          <input
            type="checkbox"
            checked={singleOnly}
            onChange={(e) => setSingleOnly(e.target.checked)}
            className="accent-brand-600"
          />
          Chỉ chốt lẻ
        </label>
      </div>

      <div className="space-y-4">
        {groups.map((c) => (
          <section key={c.id} className="glass overflow-hidden">
            <header className="flex min-h-14 flex-wrap items-center gap-2 border-b border-[var(--c-split)] px-4 py-2 lg:px-6">
              <span className="text-base font-semibold">{c.name}</span>
              <Pill cls="p-idle">{c.code}</Pill>
              <span className="ml-auto text-xs text-muted">
                {c.branches.length} chi nhánh · {c.branches.reduce((n, b) => n + b.sites.length, 0)} mục tiêu
              </span>
              {canWrite ? (
                <>
                  <button
                    className="btn !px-2 !py-1"
                    onClick={() =>
                      setDialog({ t: 'customer', customer: { id: c.id, code: c.code, name: c.name } })
                    }
                    aria-label={`Sửa khách hàng ${c.name}`}
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    className="btn !px-2 !py-1"
                    onClick={() => setDialog({ t: 'site', customerId: c.id })}
                  >
                    <Plus size={13} /> Mục tiêu
                  </button>
                </>
              ) : null}
            </header>
            {c.branches.map((b) => (
              <div key={b.name ?? '-'} className="overflow-x-auto">
                <div className="px-4 pt-3 pb-2 text-[14px] font-medium text-faint lg:px-6">
                  {b.name ?? 'Chưa phân chi nhánh'}
                </div>
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      {[
                        'Mục tiêu',
                        'Địa chỉ',
                        'Đơn vị phụ trách',
                        'Định biên',
                        'Bán kính',
                        'Loại',
                        ...(canWrite ? [''] : []),
                      ].map((h) => (
                        <th key={h} className="th">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.sites.map((s) => (
                      <tr key={s.id} className="hover:bg-brand-500/5">
                        <td className="td min-w-[180px] font-semibold">
                          {s.name} {s.isTest ? <Pill cls="p-warn">Thử</Pill> : null}
                          <div className="text-xs font-normal text-muted">{s.code}</div>
                        </td>
                        <td className="td min-w-[200px] text-soft">{s.address ?? '–'}</td>
                        <td className="td whitespace-nowrap">{s.unit.name}</td>
                        <td className="td whitespace-nowrap">
                          {s.guards}/{s.plannedGuards ?? '–'}
                        </td>
                        <td className="td whitespace-nowrap">{s.radiusM} m</td>
                        <td className="td">
                          {s.isSingleGuard ? (
                            <Pill cls="p-warn">Chốt lẻ</Pill>
                          ) : (
                            <Pill cls="p-idle">Thường</Pill>
                          )}
                        </td>
                        {canWrite ? (
                          <td className="td whitespace-nowrap">
                            <button
                              className="btn !px-2 !py-1"
                              onClick={() => setDialog({ t: 'site', siteId: s.id })}
                              aria-label={`Sửa mục tiêu ${s.name}`}
                            >
                              <Pencil size={13} />
                            </button>{' '}
                            <button
                              className="btn !px-2 !py-1"
                              onClick={() => setDialog({ t: 'posts', siteId: s.id, siteName: s.name })}
                            >
                              <List size={13} /> Vị trí
                            </button>{' '}
                            <button
                              className="btn !px-2 !py-1"
                              onClick={() => setDialog({ t: 'qr', siteId: s.id, siteName: s.name })}
                              aria-label={`Mã QR mục tiêu ${s.name}`}
                              title="Mã QR dán tại mục tiêu"
                            >
                              <QrCode size={13} />
                            </button>{' '}
                            <button
                              className="btn !px-2 !py-1"
                              onClick={() => setDialog({ t: 'standards', siteId: s.id, siteName: s.name })}
                              aria-label={`Tiêu chuẩn nhân sự ${s.name}`}
                              title="Tiêu chuẩn nhân sự khách hàng yêu cầu"
                            >
                              <ShieldCheck size={13} />
                            </button>{' '}
                            {isAdmin ? (
                              <button
                                className="btn !px-2 !py-1"
                                onClick={() =>
                                  setDialog({ t: 'move', siteId: s.id, siteName: s.name, customerId: c.id })
                                }
                                aria-label={`Chuyển mục tiêu ${s.name} sang khách hàng khác`}
                                title="Chuyển sang khách hàng khác (chỉ admin)"
                              >
                                <ArrowRightLeft size={13} />
                              </button>
                            ) : null}{' '}
                            <DeleteButton
                              path={`/api/sites/${s.id}`}
                              label={`Xóa mục tiêu ${s.name}`}
                              onDeleted={() => {
                                setActionErr('');
                                setTick((t) => t + 1);
                              }}
                              onError={setActionErr}
                            />
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </section>
        ))}
        {groups.length === 0 && !loading ? <EmptyCard text="Không có kết quả phù hợp." /> : null}
      </div>
      {dialog?.t === 'customer' ? (
        <CustomerForm customer={dialog.customer} onClose={() => setDialog(null)} onSaved={saved} />
      ) : null}
      {dialog?.t === 'site' ? (
        <SiteForm
          customerId={dialog.customerId}
          siteId={dialog.siteId}
          onClose={() => setDialog(null)}
          onSaved={saved}
        />
      ) : null}
      {dialog?.t === 'move' ? (
        <MoveSiteDialog
          siteId={dialog.siteId}
          siteName={dialog.siteName}
          currentCustomerId={dialog.customerId}
          onClose={() => setDialog(null)}
          onSaved={saved}
        />
      ) : null}
      {dialog?.t === 'standards' ? (
        <SiteStandardsDialog
          siteId={dialog.siteId}
          siteName={dialog.siteName}
          canWrite={canWrite}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.t === 'qr' ? (
        <SiteQrDialog siteId={dialog.siteId} siteName={dialog.siteName} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.t === 'posts' ? (
        <PostsDialog siteId={dialog.siteId} siteName={dialog.siteName} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
}
