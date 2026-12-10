import { createHmac, timingSafeEqual } from 'node:crypto';

export interface AccessClaims {
  /** user id */
  sub: string;
  /** session id (băm của refresh token), dùng để thu hồi khi đăng xuất */
  sid: string;
  iat: number;
  exp: number;
}

const b64 = (b: Buffer | string): string => Buffer.from(b).toString('base64url');
const HEADER = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));

const mac = (data: string, secret: string): Buffer => createHmac('sha256', secret).update(data).digest();

/** JWT HS256 tối giản (không thêm phụ thuộc). */
export function signJwt(claims: AccessClaims, secret: string): string {
  const body = `${HEADER}.${b64(JSON.stringify(claims))}`;
  return `${body}.${b64(mac(body, secret))}`;
}

/** Trả về claims nếu chữ ký đúng và chưa hết hạn, ngược lại null. */
export function verifyJwt(
  token: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): AccessClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== HEADER) return null;
  const [h, p, s] = parts as [string, string, string];
  const expected = mac(`${h}.${p}`, secret);
  const given = Buffer.from(s, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const c = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')) as Partial<AccessClaims>;
    if (
      typeof c.sub !== 'string' ||
      typeof c.sid !== 'string' ||
      typeof c.exp !== 'number' ||
      c.exp <= nowSec
    ) {
      return null;
    }
    return c as AccessClaims;
  } catch {
    return null;
  }
}
