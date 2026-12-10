'use client';

import { Plus } from 'lucide-react';
import { DataTable, type Column } from '../../../components/data-table';
import { PageHeader, Pill } from '../../../components/ui';
import { ROLES, USERS } from '../../../lib/ops-mock';

type Row = (typeof USERS)[number];
const COLUMNS: Column<Row>[] = [
  { key: 'name', header: 'Họ tên', cell: (u) => u.name, sort: (u) => u.name, className: 'font-semibold' },
  { key: 'login', header: 'Đăng nhập', cell: (u) => u.login, className: 'font-mono text-xs' },
  { key: 'role', header: 'Vai trò', cell: (u) => u.role, sort: (u) => u.role },
  { key: 'scope', header: 'Phạm vi', cell: (u) => u.scope },
  {
    key: 'status',
    header: 'Trạng thái',
    cell: (u) => <Pill cls={u.status === 'Hoạt động' ? 'p-ok' : 'p-bad'}>{u.status}</Pill>,
    sort: (u) => u.status,
  },
  { key: 'last', header: 'Lần cuối', cell: (u) => u.last, className: 'font-mono text-xs' },
];

export default function UsersPage() {
  return (
    <>
      <PageHeader
        title="Tài khoản & quyền"
        sub="Dữ liệu minh họa: chưa có API quản lý tài khoản (P1-16). Phạm vi quyền: mỗi người chỉ thấy nhân sự/mục tiêu thuộc đơn vị mình quản lý."
        actions={
          <button className="btn btn-accent" disabled>
            <Plus size={15} /> Thêm tài khoản
          </button>
        }
      />
      <div className="mb-4">
        <DataTable columns={COLUMNS} rows={USERS} rowKey={(u) => u.login} selectable />
      </div>
      <div className="glass p-4">
        <h2 className="hud mb-2">Vai trò</h2>
        <div className="flex flex-wrap gap-2">
          {ROLES.map((r) => (
            <Pill key={r} cls="p-gold">
              {r}
            </Pill>
          ))}
        </div>
      </div>
    </>
  );
}
