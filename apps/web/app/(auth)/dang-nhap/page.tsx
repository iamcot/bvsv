'use client';

import { Eye, EyeOff, Lock, User } from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Vui lòng nhập tên đăng nhập và mật khẩu.');
      return;
    }
    // TODO(P1-01): gọi POST /auth/login, đặt session cookie. Hiện chỉ là bản mô phỏng.
    setError('');
    router.push('/tong-quan');
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form onSubmit={submit} className="glass kpi w-full max-w-[400px] p-7" noValidate>
        <div className="mb-6 flex flex-col items-center text-center">
          <Image src="/logo.png" alt="Sao Vàng" width={64} height={64} priority />
          <h1 className="mt-3 text-xl font-extrabold tracking-[0.04em]">CHẤM CÔNG SAO VÀNG</h1>
          <p className="hud mt-1">Đăng nhập quản trị</p>
        </div>

        <label className="mb-1 block text-[13px] font-semibold" htmlFor="u">
          Tên đăng nhập
        </label>
        <div className="relative mb-3">
          <User size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#8a7a4a]" />
          <input
            id="u"
            className="input pl-9"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>

        <label className="mb-1 block text-[13px] font-semibold" htmlFor="p">
          Mật khẩu
        </label>
        <div className="relative mb-3">
          <Lock size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#8a7a4a]" />
          <input
            id="p"
            className="input pr-10 pl-9"
            type={show ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            type="button"
            aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            className="absolute top-1/2 right-2 -translate-y-1/2 p-1 text-[#8a7a4a]"
            onClick={() => setShow((s) => !s)}
          >
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>

        {error ? (
          <p
            role="alert"
            className="mb-3 rounded-[2px] border-l-[3px] border-red-600 bg-red-50 px-3 py-2 text-[13px] text-red-800"
          >
            {error}
          </p>
        ) : null}

        <button type="submit" className="btn btn-accent w-full py-2.5">
          Đăng nhập
        </button>
        <p className="mt-4 text-center text-xs text-[#6b5d33]">
          Quên mật khẩu? Liên hệ quản trị hệ thống. Bản demo: nhập bất kỳ để vào.
        </p>
      </form>
    </main>
  );
}
