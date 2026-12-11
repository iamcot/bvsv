import type { ReactNode } from 'react';
import { AuthProvider } from '../../components/auth-provider';
import { FieldShell } from '../../components/field/field-shell';

export default function FieldLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <FieldShell>{children}</FieldShell>
    </AuthProvider>
  );
}
