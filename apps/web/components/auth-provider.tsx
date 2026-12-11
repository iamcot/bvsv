'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ChangePasswordForm } from './change-password-form';
import { ApiError, fetchMe, logout as apiLogout, type Me } from '../lib/auth';
import { disablePush } from '../lib/push';

type Ctx = { me: Me; logout: () => Promise<void>; can: (permission: string) => boolean };
const AuthCtx = createContext<Ctx | null>(null);

export function useAuth(): Ctx {
  const v = useContext(AuthCtx);
  if (!v) throw new Error('useAuth phải nằm trong AuthProvider');
  return v;
}

/** Chặn các trang quản trị: chưa có phiên hợp lệ thì chuyển về /dang-nhap. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    fetchMe()
      .then((m) => alive && setMe(m))
      .catch((e: unknown) => {
        if (!alive) return;
        if (e instanceof ApiError && e.status === 401) router.replace('/dang-nhap');
        else setError('Không kết nối được máy chủ. Vui lòng thử lại.');
      });
    return () => {
      alive = false;
    };
  }, [router]);

  async function logout() {
    await disablePush();
    await apiLogout();
    router.replace('/dang-nhap');
  }

  if (error) {
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="glass p-6">
          <p className="mb-3 text-[13px]">{error}</p>
          <button className="btn btn-accent" onClick={() => location.reload()}>
            Tải lại
          </button>
        </div>
      </main>
    );
  }
  if (me?.mustChangePassword) {
    return (
      <main className="grid min-h-dvh place-items-center p-4">
        <div className="glass w-full max-w-[400px] p-6">
          <h1 className="text-lg font-extrabold">Đổi mật khẩu lần đầu</h1>
          <p className="mt-1 mb-4 text-[13px] text-muted">
            Mật khẩu hiện tại do quản trị cấp. Hãy đặt mật khẩu riêng của bạn để tiếp tục.
          </p>
          <ChangePasswordForm onDone={() => setMe({ ...me, mustChangePassword: false })} />
          <button className="btn mt-3 w-full" onClick={() => void logout()}>
            Đăng xuất
          </button>
        </div>
      </main>
    );
  }
  if (me && me.permissions.length === 0) {
    return (
      <main className="grid min-h-dvh place-items-center p-4">
        <div className="glass w-full max-w-[420px] p-6 text-center">
          <h1 className="text-lg font-extrabold">Tài khoản đang chờ quản lý cấp quyền</h1>
          <p className="mt-2 mb-4 text-[13px] text-muted">
            Tài khoản <b>{me.user.username}</b> đã được tạo nhưng chưa có vai trò nào. Hãy liên hệ quản lý của
            bạn để được cấp quyền, sau đó tải lại trang.
          </p>
          <div className="flex justify-center gap-2">
            <button className="btn btn-accent" onClick={() => location.reload()}>
              Tải lại
            </button>
            <button className="btn" onClick={() => void logout()}>
              Đăng xuất
            </button>
          </div>
        </div>
      </main>
    );
  }
  if (!me) {
    return (
      <main className="grid min-h-dvh place-items-center">
        <span className="hud">Đang kiểm tra phiên đăng nhập…</span>
      </main>
    );
  }
  return (
    <AuthCtx.Provider
      value={{ me, logout, can: (p) => me.permissions.includes('*') || me.permissions.includes(p) }}
    >
      {children}
    </AuthCtx.Provider>
  );
}
