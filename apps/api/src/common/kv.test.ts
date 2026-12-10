import { afterAll, describe, expect, it } from 'vitest';
import { MemoryKv, RedisKv, type Kv } from './kv.js';

// RedisKv chỉ chạy khi có REDIS_URL (CI/dev có Redis); MemoryKv luôn chạy.
const url = process.env.REDIS_URL;
const impls: [string, () => Kv][] = [['memory', () => new MemoryKv()]];
if (url) impls.push(['redis', () => new RedisKv(url, `test:${Date.now()}:`)]);

describe.each(impls)('Kv %s', (_name, make) => {
  const kv = make();
  afterAll(() => kv.close());
  it('set/get/del', async () => {
    await kv.set('a', 'x', 5);
    expect(await kv.get('a')).toBe('x');
    await kv.del('a');
    expect(await kv.get('a')).toBeNull();
  });
  it('incr counts and sets a ttl once', async () => {
    expect(await kv.incr('c', 30)).toBe(1);
    expect(await kv.incr('c', 30)).toBe(2);
    expect(await kv.ttl('c')).toBeGreaterThan(0);
    expect(await kv.ttl('missing')).toBe(0);
  });
  it('expires', async () => {
    await kv.set('e', 'x', 1);
    await new Promise((r) => setTimeout(r, 1200));
    expect(await kv.get('e')).toBeNull();
  });
});
