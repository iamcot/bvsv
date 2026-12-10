/** Cấu hình đọc từ môi trường, kiểm tra khi khởi động. */
export interface AuthConfig {
  jwtSecret: string;
  accessTtlSec: number;
  refreshTtlSec: number;
  /** Số lần sai liên tiếp trước khi khóa tạm. */
  maxFailedLogins: number;
  lockoutSec: number;
  secureCookie: boolean;
}

export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

export function loadAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const jwtSecret = env.JWT_SECRET ?? '';
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be set (at least 32 characters)');
  const num = (v: string | undefined, d: number): number => (v && Number(v) > 0 ? Number(v) : d);
  return {
    jwtSecret,
    accessTtlSec: num(env.ACCESS_TOKEN_TTL_SEC, 15 * 60),
    refreshTtlSec: num(env.REFRESH_TOKEN_TTL_SEC, 30 * 24 * 3600),
    maxFailedLogins: num(env.MAX_FAILED_LOGINS, 5),
    lockoutSec: num(env.LOGIN_LOCKOUT_SEC, 15 * 60),
    secureCookie: env.NODE_ENV === 'production',
  };
}
