'use client';

import { Eye, EyeOff } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ApiError, fetchMe, isAdminUser, login } from '../../lib/auth';
import { GlowStar } from './glow-star';
import { ServerClock } from './server-clock';

const labelCls = 'flex flex-col gap-1.5 font-mono text-[11px] tracking-[0.16em] text-[#c9b06a]';
const inputCls =
  'login-input h-12 w-full rounded-[3px] px-3.5 font-sans text-base tracking-normal md:h-11 md:text-[15px]';

export function LoginScreen({ serverNow }: { serverNow: number }) {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');

  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Vui lòng nhập tên đăng nhập và mật khẩu.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await login(username.trim(), password);
      let admin = false;
      try {
        admin = isAdminUser((await fetchMe()).permissions);
      } catch {
        /* không đọc được quyền thì vào trang điểm danh; trang tự kiểm tra lại */
      }
      router.replace(admin ? '/quan-tri/tong-quan' : '/');
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        const min = Math.ceil((err.retryAfterSec ?? 900) / 60);
        setError(`Đăng nhập sai nhiều lần, tài khoản tạm khóa khoảng ${min} phút.`);
      } else if (err instanceof ApiError && err.status < 500) {
        setError(err.message);
      } else {
        setError('Không kết nối được máy chủ. Vui lòng thử lại.');
      }
      setBusy(false);
    }
  }

  return (
    <main className="login-night relative flex min-h-dvh flex-col items-center overflow-hidden px-6 pt-9 pb-[68px] text-[#f4ecd4] md:justify-center md:pt-0">
      {/* Desktop: ngôi sao lớn làm nền, căn giữa màn hình */}
      <GlowStar className="pointer-events-none absolute top-1/2 left-1/2 hidden h-[min(900px,115vh)] w-[min(900px,115vh)] -translate-x-1/2 -translate-y-[52%] md:block" />

      <div className="relative flex w-full flex-col items-center">
        {/* Điện thoại: sao bao quanh logo ở nửa trên, không bị form che */}
        <div className="relative h-[330px] w-[340px] md:hidden">
          <GlowStar strong className="absolute inset-0 h-[340px] w-[340px]" />
          <Image
            src="/logo.png"
            alt="Bảo vệ Sao Vàng"
            width={96}
            height={96}
            priority
            className="logo-glow absolute top-[139px] left-[122px]"
          />
        </div>
        <Image
          src="/logo.png"
          alt="Bảo vệ Sao Vàng"
          width={104}
          height={104}
          priority
          className="logo-glow hidden md:block"
        />

        <h1 className="mt-2.5 mb-1.5 text-xl font-extrabold tracking-[0.1em] md:mt-[18px] md:text-2xl md:tracking-[0.12em]">
          SAO VÀNG · TRỰC BAN
        </h1>
        <p className="font-mono text-[11px] tracking-[0.24em] text-[#c9b06a]">XÁC THỰC NGƯỜI DÙNG</p>

        <form
          onSubmit={submit}
          noValidate
          className="login-hud mt-5 flex w-full max-w-[380px] flex-col gap-3.5 rounded-[3px] px-7 py-[26px] md:mt-6"
        >
          <label className={labelCls}>
            TÊN ĐĂNG NHẬP
            <input
              className={inputCls}
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <label className={labelCls}>
            MẬT KHẨU
            <span className="relative">
              <input
                className={`${inputCls} pr-11`}
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="absolute top-1/2 right-1.5 grid h-9 w-9 -translate-y-1/2 place-items-center text-[#c9b06a] hover:text-[#ffe08a]"
                onClick={() => setShow((s) => !s)}
              >
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>

          {error ? (
            <p role="alert" className="rounded-[3px] bg-red-950/60 px-3 py-2 text-[13px] text-red-200">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={busy}
            className="btn-accent mt-1.5 h-[50px] rounded-[3px] border font-sans text-[15px] font-bold tracking-[0.08em] md:h-[46px]"
          >
            {busy ? 'ĐANG XÁC THỰC…' : 'VÀO CA LÀM VIỆC'}
          </button>
          <p className="text-center text-xs text-[#b5a576]">Quên mật khẩu? Liên hệ quản trị hệ thống.</p>
          <p className="text-center text-xs text-[#b5a576]">
            Chưa có tài khoản?{' '}
            <Link href="/dang-ky" className="font-semibold text-[#ffe08a] underline">
              Đăng ký bằng số điện thoại và CCCD
            </Link>
          </p>
        </form>
      </div>

      <footer className="absolute inset-x-0 bottom-0 flex h-11 items-center justify-between border-t border-[#e8b423]/20 bg-[#0a0805]/60 px-4 font-mono text-[10px] tracking-[0.12em] text-[#b5a576] md:px-8 md:text-[11px] md:tracking-[0.14em]">
        <span className="flex items-center gap-2">
          <span className="h-[7px] w-[7px] rounded-full bg-green-400" />
          KẾT NỐI BẢO MẬT
        </span>
        <span className="hidden md:inline">
          <ServerClock serverNow={serverNow} />
        </span>
        <span className="md:hidden">
          <ServerClock serverNow={serverNow} compact />
        </span>
        <span className="hidden md:inline">PHIÊN ĐĂNG NHẬP ĐƯỢC GHI NHẬT KÝ</span>
      </footer>
    </main>
  );
}
