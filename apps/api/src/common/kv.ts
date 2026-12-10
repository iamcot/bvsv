import { Redis } from 'ioredis';

/** Kho khóa-giá trị có hạn: Redis khi chạy thật, bộ nhớ cho dev/test một tiến trình. */
export interface Kv {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSec: number): Promise<void>;
  del(key: string): Promise<void>;
  /** Tăng bộ đếm; đặt hạn ttlSec ở lần đầu. Trả giá trị mới. */
  incr(key: string, ttlSec: number): Promise<number>;
  /** Số giây còn lại, 0 nếu không có/hết hạn. */
  ttl(key: string): Promise<number>;
  close(): Promise<void>;
}

export const KV = Symbol('KV');

export class MemoryKv implements Kv {
  private readonly m = new Map<string, { v: string; until: number }>();
  constructor(private readonly now: () => number = Date.now) {}
  private live(key: string) {
    const e = this.m.get(key);
    if (e && e.until <= this.now()) {
      this.m.delete(key);
      return undefined;
    }
    return e;
  }
  async get(key: string) {
    return this.live(key)?.v ?? null;
  }
  async set(key: string, value: string, ttlSec: number) {
    this.m.set(key, { v: value, until: this.now() + ttlSec * 1000 });
  }
  async del(key: string) {
    this.m.delete(key);
  }
  async incr(key: string, ttlSec: number) {
    const e = this.live(key);
    const n = Number(e?.v ?? 0) + 1;
    this.m.set(key, { v: String(n), until: e?.until ?? this.now() + ttlSec * 1000 });
    return n;
  }
  async ttl(key: string) {
    const e = this.live(key);
    return e ? Math.ceil((e.until - this.now()) / 1000) : 0;
  }
  async close() {}
}

export class RedisKv implements Kv {
  private readonly r: Redis;
  constructor(
    url: string,
    private readonly prefix = 'bvsv:',
  ) {
    this.r = new Redis(url, { maxRetriesPerRequest: 2, lazyConnect: false });
  }
  async get(key: string) {
    return this.r.get(this.prefix + key);
  }
  async set(key: string, value: string, ttlSec: number) {
    await this.r.set(this.prefix + key, value, 'EX', Math.max(1, Math.ceil(ttlSec)));
  }
  async del(key: string) {
    await this.r.del(this.prefix + key);
  }
  async incr(key: string, ttlSec: number) {
    const k = this.prefix + key;
    const n = await this.r.incr(k);
    if (n === 1) await this.r.expire(k, Math.max(1, Math.ceil(ttlSec)));
    return n;
  }
  async ttl(key: string) {
    return Math.max(0, await this.r.ttl(this.prefix + key));
  }
  async close() {
    await this.r.quit();
  }
}

export function createKv(env: NodeJS.ProcessEnv = process.env): Kv {
  if (env.REDIS_URL) return new RedisKv(env.REDIS_URL);
  if (env.NODE_ENV === 'production') throw new Error('REDIS_URL is required in production');
  return new MemoryKv();
}
