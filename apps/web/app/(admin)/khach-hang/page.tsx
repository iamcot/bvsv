'use client';

import { Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PageHeader, Pill } from '../../../components/ui';
import { CUSTOMERS, EMPLOYEES, branchName } from '../../../lib/mock';
import { matches } from '../../../lib/text';

export default function CustomersPage() {
  const [q, setQ] = useState('');
  const [singleOnly, setSingleOnly] = useState(false);

  const groups = useMemo(
    () =>
      CUSTOMERS.map((c) => ({
        ...c,
        sites: c.sites.filter(
          (s) =>
            (!singleOnly || s.isSingleGuard) &&
            matches(`${c.name} ${c.code} ${s.name} ${s.address} ${s.code}`, q),
        ),
      })).filter((c) => c.sites.length > 0),
    [q, singleOnly],
  );
  const guardsAt = (siteName: string) =>
    EMPLOYEES.filter((e) => e.site === siteName && e.status !== 'resigned').length;

  return (
    <>
      <PageHeader
        title="Khách hàng & mục tiêu"
        sub="Mục tiêu có tọa độ + bán kính chấm công; chốt lẻ (1 bảo vệ) được phép chấm hộ từ xa."
        actions={
          <button className="btn btn-accent" disabled title="Có ở task P1-07">
            <Plus size={15} /> Thêm mục tiêu
          </button>
        }
      />

      <div className="glass mb-3 flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#8a7a4a]" />
          <input
            className="input pl-9"
            placeholder="Tìm khách hàng, mục tiêu, địa chỉ…"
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
              <span className="ml-auto font-mono text-xs text-[#6b5d33]">{c.sites.length} mục tiêu</span>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    {['Mục tiêu', 'Địa chỉ', 'Chi nhánh', 'Định biên', 'Bán kính', 'Loại'].map((h) => (
                      <th key={h} className="th">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {c.sites.map((s) => {
                    const have = guardsAt(s.name);
                    return (
                      <tr key={s.id} className="hover:bg-brand-500/5">
                        <td className="td min-w-[180px] font-semibold">
                          {s.name}
                          <div className="font-mono text-[11px] font-normal text-[#6b5d33]">{s.code}</div>
                        </td>
                        <td className="td min-w-[200px] text-[#4a3f1a]">{s.address}</td>
                        <td className="td whitespace-nowrap">{branchName(s.branchCode)}</td>
                        <td className="td font-mono whitespace-nowrap">
                          {have}/{s.plannedGuards}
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ))}
        {groups.length === 0 ? (
          <div className="glass p-8 text-center text-[#6b5d33]">Không có kết quả phù hợp.</div>
        ) : null}
      </div>
    </>
  );
}
