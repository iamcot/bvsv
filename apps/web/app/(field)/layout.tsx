import type { ReactNode } from 'react';
import { AuthProvider } from '../../components/auth-provider';
import { FieldTheme } from '../../components/field/field-theme';
import { FieldShell } from '../../components/field/field-shell';

export default function FieldLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <FieldTheme>
        <FieldShell>{children}</FieldShell>
      </FieldTheme>
    </AuthProvider>
  );
}
