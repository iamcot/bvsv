import type { ReactNode } from 'react';
import { AuthProvider } from '../../components/auth-provider';
import { AdminGuard } from '../../components/admin-guard';
import { AppShell } from '../../components/app-shell';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <AdminGuard>
        <AppShell>{children}</AppShell>
      </AdminGuard>
    </AuthProvider>
  );
}
