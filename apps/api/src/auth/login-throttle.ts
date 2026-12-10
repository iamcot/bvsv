import { Inject, Injectable } from '@nestjs/common';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';
import { KV, type Kv } from '../common/kv.js';

/** Khóa tạm theo tên đăng nhập sau N lần sai liên tiếp; trạng thái ở Kv (Redis) nên dùng chung nhiều tiến trình. */
@Injectable()
export class LoginThrottle {
  constructor(
    @Inject(KV) private readonly kv: Kv,
    @Inject(AUTH_CONFIG) private readonly cfg: AuthConfig,
  ) {}

  /** Số giây còn bị khóa, 0 nếu không. */
  lockedFor(name: string): Promise<number> {
    return this.kv.ttl(`login:lock:${name}`);
  }
  async fail(name: string): Promise<void> {
    const n = await this.kv.incr(`login:fails:${name}`, this.cfg.lockoutSec);
    if (n >= this.cfg.maxFailedLogins) {
      await this.kv.set(`login:lock:${name}`, '1', this.cfg.lockoutSec);
      await this.kv.del(`login:fails:${name}`);
    }
  }
  async clear(name: string): Promise<void> {
    await this.kv.del(`login:fails:${name}`);
  }
}
