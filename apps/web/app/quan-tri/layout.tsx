import type { ReactNode } from 'react';
import { AuthProvider } from '../../components/auth-provider';
import { AdminGuard } from '../../components/admin-guard';
import { AppShell } from '../../components/app-shell';
import { WorkUnitProvider } from '../../components/work-unit';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <AdminGuard>
        <WorkUnitProvider>
          <AppShell>{children}</AppShell>
        </WorkUnitProvider>
      </AdminGuard>
    </AuthProvider>
  );
}
