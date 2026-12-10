'use client';

import { Search } from 'lucide-react';
import { useState } from 'react';
import { DataTable, type Column } from '../../../components/data-table';
import { PageHeader } from '../../../components/ui';
import { AUDIT } from '../../../lib/ops-mock';
import { matches } from '../../../lib/text';

type Row = (typeof AUDIT)[number];
const COLUMNS: Column<Row>[] = [
  { key: 't', header: 'Thời gian', cell: (a) => a.t, className: 'font-mono text-xs whitespace-nowrap' },
  { key: 'user', header: 'Người dùng', cell: (a) => a.user, sort: (a) => a.user },
  {
    key: 'action',
    header: 'Hành động',
    cell: (a) => a.action,
    sort: (a) => a.action,
    className: 'font-semibold',
  },
  { key: 'target', header: 'Đối tượng', cell: (a) => a.target },
  { key: 'ip', header: 'IP', cell: (a) => a.ip, className: 'font-mono text-xs' },
];

export default function AuditPage() {
  const [q, setQ] = useState('');
  const rows = AUDIT.filter((a) => matches(`${a.user} ${a.action} ${a.target}`, q));
  return (
    <>
      <PageHeader title="Nhật ký" sub="Nhật ký vết nối chuỗi hash, không sửa/xóa được (P1-03)." />
      <div className="glass mb-3 p-3">
        <div className="relative">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
          <input
            className="input pl-9"
            placeholder="Tìm người dùng, hành động…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      <DataTable columns={COLUMNS} rows={rows} rowKey={(a) => a.t + a.action} />
    </>
  );
}
