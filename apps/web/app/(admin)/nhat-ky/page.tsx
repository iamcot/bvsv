'use client';

import { Search } from 'lucide-react';
import { useState } from 'react';
import { EmptyRow, PageHeader } from '../../../components/ui';
import { AUDIT } from '../../../lib/ops-mock';
import { matches } from '../../../lib/text';

export default function AuditPage() {
  const [q, setQ] = useState('');
  const rows = AUDIT.filter((a) => matches(`${a.user} ${a.action} ${a.target}`, q));
  return (
    <>
      <PageHeader title="Nhật ký" sub="Nhật ký vết nối chuỗi hash, không sửa/xóa được (P1-03)." />
      <div className="glass mb-3 p-3">
        <div className="relative">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#8a7a4a]" />
          <input
            className="input pl-9"
            placeholder="Tìm người dùng, hành động…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      <div className="glass overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {['Thời gian', 'Người dùng', 'Hành động', 'Đối tượng', 'IP'].map((h) => (
                <th key={h} className="th">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((a, i) => (
              <tr key={i}>
                <td className="td font-mono text-xs whitespace-nowrap">{a.t}</td>
                <td className="td">{a.user}</td>
                <td className="td font-semibold">{a.action}</td>
                <td className="td">{a.target}</td>
                <td className="td font-mono text-xs">{a.ip}</td>
              </tr>
            ))}
            {rows.length === 0 ? <EmptyRow colSpan={5} /> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
