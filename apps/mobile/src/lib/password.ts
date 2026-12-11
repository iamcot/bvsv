import type { Check } from './rules-base';

export function checkNewPassword(oldPw: string, next: string, again: string): Check {
  if (!oldPw) return { ok: false, error: 'Nhập mật khẩu hiện tại.' };
  if (next.length < 8) return { ok: false, error: 'Mật khẩu mới cần ít nhất 8 ký tự.' };
  if (next === oldPw) return { ok: false, error: 'Mật khẩu mới phải khác mật khẩu cũ.' };
  if (next !== again) return { ok: false, error: 'Hai lần nhập mật khẩu mới không khớp.' };
  return { ok: true };
}
