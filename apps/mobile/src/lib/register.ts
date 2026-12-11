import type { Check } from './rules-base';

/** CCCD 12 số (hoặc CMND 9 số). */
export const isCccd = (s: string) => /^(\d{9}|\d{12})$/.test(s.replace(/\s/g, ''));

export function checkRegister(input: {
  cccd: string;
  phone: string;
  password: string;
  again: string;
}): Check {
  if (!isCccd(input.cccd)) return { ok: false, error: 'CCCD gồm 12 số (hoặc 9 số với CMND).' };
  const phone = input.phone.replace(/[\s.-]/g, '');
  if (!/^(\+?84|0)\d{8,10}$/.test(phone)) return { ok: false, error: 'Số điện thoại chưa đúng.' };
  if (input.password.length < 8) return { ok: false, error: 'Mật khẩu cần ít nhất 8 ký tự.' };
  if (input.password !== input.again) return { ok: false, error: 'Hai lần nhập mật khẩu không khớp.' };
  return { ok: true };
}
