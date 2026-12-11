'use client';

import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PageHeader, Pill } from '../../../components/ui';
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
export default function CustomersPage() {
  const [q, setQ] = useState('');
  const [singleOnly, setSingleOnly] = useState(false);
  const [data, setData] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiFetch('/api/customers');
        if (!res.ok)
          throw new Error(
            res.status === 403 ? 'Bạn không có quyền xem khách hàng.' : 'Không tải được danh sách.',
          );
        setData((await res.json()) as Customer[]);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Không tải được danh sách.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const groups = useMemo(
    () =>
      data
        .map((c) => ({
          ...c,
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
        .filter((c) => c.branches.length > 0),
    [data, q, singleOnly],
  );

  return (
    <>
      <PageHeader
        title="Khách hàng & mục tiêu"
        sub="Khách hàng → chi nhánh của khách → mục tiêu. Mục tiêu có tọa độ + bán kính chấm công; chốt lẻ (1 bảo vệ) được phép chấm hộ từ xa."
      />
      {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}

      <div className="glass mb-3 flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
          <input
            className="input pl-9"
            placeholder="Tìm khách hàng, chi nhánh, mục tiêu, địa chỉ…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={singleOnly}
            onChange={(e) => setSingleOnly(e.target.checked)}
            className="accent-brand-600"
          />
          Chỉ chốt lẻ
        </label>
      </div>

      <div className="space-y-3">
        {groups.map((c) => (
          <section key={c.id} className="glass overflow-hidden">
            <header className="flex items-center gap-2 border-b border-[rgb(150_120_40/0.15)] bg-brand-500/8 px-3 py-2.5">
              <b>{c.name}</b>
              <Pill cls="p-idle">{c.code}</Pill>
              <span className="ml-auto font-mono text-xs text-muted">
                {c.branches.length} chi nhánh · {c.branches.reduce((n, b) => n + b.sites.length, 0)} mục tiêu
              </span>
            </header>
            {c.branches.map((b) => (
              <div key={b.name ?? '-'} className="overflow-x-auto">
                <div className="px-3 pt-2 text-[13px] font-semibold text-muted">
                  {b.name ?? 'Chưa phân chi nhánh'}
                </div>
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      {['Mục tiêu', 'Địa chỉ', 'Đơn vị phụ trách', 'Định biên', 'Bán kính', 'Loại'].map(
                        (h) => (
                          <th key={h} className="th">
                            {h}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {b.sites.map((s) => (
                      <tr key={s.id} className="hover:bg-brand-500/5">
                        <td className="td min-w-[180px] font-semibold">
                          {s.name}
                          <div className="font-mono text-[11px] font-normal text-muted">{s.code}</div>
                        </td>
                        <td className="td min-w-[200px] text-soft">{s.address ?? '–'}</td>
                        <td className="td whitespace-nowrap">{s.unit.name}</td>
                        <td className="td font-mono whitespace-nowrap">
                          {s.guards}/{s.plannedGuards ?? '–'}
                        </td>
                        <td className="td font-mono whitespace-nowrap">{s.radiusM} m</td>
                        <td className="td">
                          {s.isSingleGuard ? (
                            <Pill cls="p-warn">Chốt lẻ</Pill>
                          ) : (
                            <Pill cls="p-idle">Thường</Pill>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </section>
        ))}
        {groups.length === 0 && !loading ? (
          <div className="glass p-8 text-center text-muted">Không có kết quả phù hợp.</div>
        ) : null}
      </div>
    </>
  );
}
