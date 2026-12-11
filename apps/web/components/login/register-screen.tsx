'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';

const labelCls = 'flex flex-col gap-1.5 font-mono text-[11px] tracking-[0.16em] text-[#c9b06a]';
const inputCls =
  'login-input h-12 w-full rounded-[3px] px-3.5 font-sans text-base tracking-normal md:h-11 md:text-[15px]';

/** Tự đăng ký: nhân viên đã có trong danh sách nhập, khớp SĐT + CCCD thì tạo tài khoản (chưa có vai trò). */
export function RegisterScreen() {
  const [cccd, setCccd] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const id = cccd.replace(/\s/g, '');
    const ph = phone.replace(/[\s.-]/g, '');
    if (!/^(\d{9}|\d{12})$/.test(id)) return setError('CCCD gồm 12 số (hoặc CMND 9 số).');
    if (!/^\d{9,11}$/.test(ph)) return setError('Số điện thoại chưa đúng.');
    if (password.length < 8) return setError('Mật khẩu tối thiểu 8 ký tự.');
    if (password !== again) return setError('Hai mật khẩu chưa giống nhau.');
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cccd: id, phone: ph, password }),
      });
      const body = (await res.json().catch(() => ({}))) as { username?: string; message?: string | string[] };
      if (res.status === 201) setDone(body.username ?? ph);
      else if (res.status === 429) setError('Thử quá nhiều lần. Vui lòng quay lại sau ít phút.');
      else if (res.status < 500)
        setError(typeof body.message === 'string' ? body.message : 'Thông tin chưa hợp lệ.');
      else setError('Máy chủ đang lỗi. Vui lòng thử lại.');
    } catch {
      setError('Không kết nối được máy chủ. Vui lòng thử lại.');
    }
    setBusy(false);
  }

  return (
    <main className="login-night relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6 py-8 text-[#f4ecd4]">
      <Image src="/logo.png" alt="Bảo vệ Sao Vàng" width={72} height={72} priority className="logo-glow" />
      <h1 className="mt-3 mb-1 text-xl font-extrabold tracking-[0.1em]">ĐĂNG KÝ TÀI KHOẢN</h1>
      <p className="font-mono text-[11px] tracking-[0.2em] text-[#c9b06a]">
        DÀNH CHO NHÂN VIÊN CÓ TRONG DANH SÁCH
      </p>

      {done ? (
        <div className="login-hud mt-5 w-full max-w-[380px] rounded-[3px] px-7 py-[26px] text-center">
          <p className="text-[15px] font-bold">Đã tạo tài khoản</p>
          <p className="mt-2 text-[13px]">
            Tên đăng nhập của bạn: <b className="font-mono text-[#ffe08a]">{done}</b>
          </p>
          <p className="mt-2 text-[13px] text-[#b5a576]">
            Tài khoản chưa có quyền. Quản lý sẽ cấp quyền sau; bạn vẫn đăng nhập được để xem trạng thái.
          </p>
          <Link
            href="/dang-nhap"
            className="btn-accent mt-4 grid h-[46px] place-items-center rounded-[3px] border text-[15px] font-bold"
          >
            ĐI TỚI ĐĂNG NHẬP
          </Link>
        </div>
      ) : (
        <form
          onSubmit={submit}
          noValidate
          className="login-hud mt-5 flex w-full max-w-[380px] flex-col gap-3.5 rounded-[3px] px-7 py-[26px]"
        >
          <label className={labelCls}>
            SỐ CĂN CƯỚC CÔNG DÂN
            <input
              className={inputCls}
              inputMode="numeric"
              autoComplete="off"
              value={cccd}
              onChange={(e) => setCccd(e.target.value)}
            />
          </label>
          <label className={labelCls}>
            SỐ ĐIỆN THOẠI (SẼ LÀ TÊN ĐĂNG NHẬP)
            <input
              className={inputCls}
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <label className={labelCls}>
            MẬT KHẨU (TỐI THIỂU 8 KÝ TỰ)
            <input
              className={inputCls}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label className={labelCls}>
            NHẬP LẠI MẬT KHẨU
            <input
              className={inputCls}
              type="password"
              autoComplete="new-password"
              value={again}
              onChange={(e) => setAgain(e.target.value)}
            />
          </label>
          {error ? (
            <p role="alert" className="rounded-[3px] bg-red-950/60 px-3 py-2 text-[13px] text-red-200">
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={busy}
            className="btn-accent mt-1.5 h-[50px] rounded-[3px] border text-[15px] font-bold tracking-[0.08em] md:h-[46px]"
          >
            {busy ? 'ĐANG TẠO…' : 'TẠO TÀI KHOẢN'}
          </button>
          <p className="text-center text-xs text-[#b5a576]">
            Đã có tài khoản?{' '}
            <Link href="/dang-nhap" className="font-semibold text-[#ffe08a] underline">
              Đăng nhập
            </Link>
          </p>
        </form>
      )}
    </main>
  );
}
