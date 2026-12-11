'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { isAdminUser } from '../lib/auth';
import { useAuth } from './auth-provider';

/** Người chỉ có quyền điểm danh (cán bộ chỉ huy/nghiệp vụ) không vào khối quản trị: chuyển về trang điểm danh. */
export function AdminGuard({ children }: { children: ReactNode }) {
  const { me } = useAuth();
  const router = useRouter();
  const ok = isAdminUser(me.permissions);
  useEffect(() => {
    if (!ok) router.replace('/');
  }, [ok, router]);
  return ok ? <>{children}</> : null;
}
