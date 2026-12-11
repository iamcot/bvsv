'use client';

import { useState, type FormEvent } from 'react';
import { changePassword } from '../lib/auth';

/** Form đổi mật khẩu dùng cho cả màn bắt buộc đổi lần đầu và trang đổi mật khẩu tự nguyện. */
export function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (newPw.length < 8) return setErr('Mật khẩu mới phải có ít nhất 8 ký tự.');
    if (newPw !== again) return setErr('Hai lần nhập mật khẩu mới chưa khớp.');
    if (newPw === oldPw) return setErr('Mật khẩu mới phải khác mật khẩu hiện tại.');
    setBusy(true);
    const e2 = await changePassword(oldPw, newPw);
    setBusy(false);
    if (e2) return setErr(e2);
    setErr('');
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <label className="block text-[13px] font-semibold">
        Mật khẩu hiện tại
        <input
          className="input mt-1 font-normal"
          type="password"
          autoComplete="current-password"
          value={oldPw}
          onChange={(e) => setOldPw(e.target.value)}
          required
        />
      </label>
      <label className="block text-[13px] font-semibold">
        Mật khẩu mới (từ 8 ký tự)
        <input
          className="input mt-1 font-normal"
          type="password"
          autoComplete="new-password"
          value={newPw}
          onChange={(e) => setNewPw(e.target.value)}
          required
        />
      </label>
      <label className="block text-[13px] font-semibold">
        Nhập lại mật khẩu mới
        <input
          className="input mt-1 font-normal"
          type="password"
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          required
        />
      </label>
      {err ? (
        <p role="alert" className="text-[13px] text-red-700">
          {err}
        </p>
      ) : null}
      <button type="submit" className="btn btn-accent w-full" disabled={busy}>
        {busy ? 'Đang đổi…' : 'Đổi mật khẩu'}
      </button>
    </form>
  );
}
