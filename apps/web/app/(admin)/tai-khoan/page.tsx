import { Plus } from 'lucide-react';
import { PageHeader, Pill } from '../../../components/ui';
import { ROLES, USERS } from '../../../lib/ops-mock';

export default function UsersPage() {
  return (
    <>
      <PageHeader
        title="Tài khoản & quyền"
        sub="Phạm vi quyền: mỗi người chỉ thấy nhân sự/mục tiêu thuộc đơn vị mình quản lý."
        actions={
          <button className="btn btn-accent" disabled>
            <Plus size={15} /> Thêm tài khoản
          </button>
        }
      />
      <div className="glass mb-4 overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {['Họ tên', 'Đăng nhập', 'Vai trò', 'Phạm vi', 'Trạng thái', 'Lần cuối'].map((h) => (
                <th key={h} className="th">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {USERS.map((u) => (
              <tr key={u.login}>
                <td className="td font-semibold">{u.name}</td>
                <td className="td font-mono text-xs">{u.login}</td>
                <td className="td">{u.role}</td>
                <td className="td">{u.scope}</td>
                <td className="td">
                  <Pill cls={u.status === 'Hoạt động' ? 'p-ok' : 'p-bad'}>{u.status}</Pill>
                </td>
                <td className="td font-mono text-xs">{u.last}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
