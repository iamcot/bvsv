import { Inject, Injectable } from '@nestjs/common';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';

/** Khóa tạm theo tên đăng nhập sau N lần sai liên tiếp (trong bộ nhớ; đổi sang Redis khi chạy nhiều tiến trình). */
@Injectable()
export class LoginThrottle {
  private readonly state = new Map<string, { fails: number; lockedUntil: number }>();
  constructor(@Inject(AUTH_CONFIG) private readonly cfg: AuthConfig) {}

  /** Số giây còn bị khóa, 0 nếu không. */
  lockedFor(name: string, now: Date): number {
    const s = this.state.get(name);
    if (!s || s.lockedUntil <= now.getTime()) return 0;
    return Math.ceil((s.lockedUntil - now.getTime()) / 1000);
  }
  fail(name: string, now: Date): void {
    const s = this.state.get(name) ?? { fails: 0, lockedUntil: 0 };
    s.fails = s.lockedUntil && s.lockedUntil <= now.getTime() ? 1 : s.fails + 1;
    if (s.fails >= this.cfg.maxFailedLogins) s.lockedUntil = now.getTime() + this.cfg.lockoutSec * 1000;
    this.state.set(name, s);
  }
  clear(name: string): void {
    this.state.delete(name);
  }
}
