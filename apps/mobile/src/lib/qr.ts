import type { Guard } from '../types';

/**
 * Thẻ QR chỉ chứa token (không chứa CCCD). Định dạng chấp nhận: `BVSV:<token>` hoặc `<token>` trần.
 * Ở bản giả, token = mã nhân viên; bản thật tra token → nhân viên ở server (P2-05).
 */
export function parseQrToken(data: string): string | null {
  const s = data.trim();
  const m = /^bvsv:(.+)$/i.exec(s);
  const token = (m ? m[1]! : s).trim();
  return /^[A-Za-z0-9_-]{4,64}$/.test(token) ? token : null;
}

export function guardByToken(guards: Guard[], token: string): Guard | undefined {
  const t = token.toUpperCase();
  return guards.find((g) => g.code.toUpperCase() === t);
}
