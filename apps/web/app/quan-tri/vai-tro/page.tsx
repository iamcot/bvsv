'use client';

import { useAuth } from '../../../components/auth-provider';
import { PageHeader, Pill, StateNote } from '../../../components/ui';
import { permLabel } from '../../../lib/permissions';
import { useApi } from '../../../lib/use-api';

type Role = { code: string; name: string; permissions: string[]; assignable?: boolean };

export default function RolesPage() {
  const { can } = useAuth();
  const roles = useApi<Role[]>(can('users.read') ? '/api/roles' : null);

  return (
    <>
      <PageHeader
        title="Vai trò & quyền"
        sub="Quyền của từng vai trò (chỉ xem). Phạm vi dữ liệu do đơn vị và mục tiêu được giao quyết định, không nằm trong vai trò."
      />
      {!can('users.read') ? <p className="text-sm text-muted">Bạn không có quyền xem trang này.</p> : null}
      <StateNote loading={roles.loading && !roles.data} error={roles.error}>
        <div className="grid gap-3 md:grid-cols-2">
          {(roles.data ?? []).map((r) => (
            <section key={r.code} className="glass p-3.5">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold">{r.name}</h2>
                <span className="font-mono text-xs text-muted">{r.code}</span>
                {r.assignable === false ? <Pill cls="p-idle">Bạn không cấp được</Pill> : null}
              </div>
              <ul className="flex flex-wrap gap-1.5">
                {r.permissions.map((p) => (
                  <li key={p}>
                    <Pill cls="p-ok">
                      <span title={p}>{permLabel(p)}</span>
                    </Pill>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </StateNote>
    </>
  );
}
