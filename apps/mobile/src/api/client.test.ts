import { describe, expect, it } from 'vitest';
import { ApiError, createApiClient, uuid4 } from './client';
import { memoryStore } from './kv';

type Handler = (url: string, init: RequestInit) => { status: number; body?: unknown };

function setup(handler: Handler) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = handler(url, init);
    return new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), { status: r.status });
  }) as unknown as typeof fetch;
  const store = memoryStore();
  const client = createApiClient({ baseUrl: 'http://x/api/', store, fetchImpl });
  return { client, calls, store };
}

const pair = (n: number) => ({
  accessToken: `a${n}`,
  refreshToken: `r${n}`.padEnd(30, 'x'),
  accessExpiresAt: '2030-01-01T00:00:00Z',
  user: { id: 'u1', username: 'quang', fullName: 'Trần Minh Quang' },
});

describe('api client', () => {
  it('logs in as mobile with a stable 36-char deviceId and stores refresh token', async () => {
    const { client, calls, store } = setup(() => ({ status: 200, body: pair(1) }));
    const u = await client.login('quang', 'pw');
    expect(u.fullName).toBe('Trần Minh Quang');
    const body = JSON.parse(calls[0]!.init.body as string);
    expect(body.client).toBe('mobile');
    expect(body.deviceId).toHaveLength(36);
    expect(await store.get('bvsv.refresh')).toBe(pair(1).refreshToken);
    expect(await client.deviceId()).toBe(body.deviceId);
  });

  it('surfaces login errors with message and retry hint', async () => {
    const { client } = setup(() => ({ status: 429, body: { message: 'Tạm khóa', retryAfterSec: 60 } }));
    const e = await client.login('a', 'b').catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(429);
    expect(e.retryAfterSec).toBe(60);
  });

  it('refreshes once on 401 and retries, sharing one refresh across parallel calls', async () => {
    let refreshCount = 0;
    const { client, calls } = setup((url, init) => {
      if (url.endsWith('/auth/login')) return { status: 200, body: pair(1) };
      if (url.endsWith('/auth/refresh')) {
        refreshCount++;
        return { status: 200, body: pair(2) };
      }
      const auth = (init.headers as Record<string, string>).authorization;
      return auth === 'Bearer a2' ? { status: 200, body: { ok: 1 } } : { status: 401 };
    });
    await client.login('q', 'p');
    const [a, b] = await Promise.all([client.get('/x'), client.get('/y')]);
    expect(a).toEqual({ ok: 1 });
    expect(b).toEqual({ ok: 1 });
    expect(refreshCount).toBe(1);
    expect(calls.some((c) => c.url.endsWith('/auth/refresh'))).toBe(true);
  });

  it('drops stored session when refresh is rejected', async () => {
    const { client, store } = setup((url) =>
      url.endsWith('/auth/login') ? { status: 200, body: pair(1) } : { status: 401 },
    );
    await client.login('q', 'p');
    expect(await client.restore()).toBeNull();
    expect(await store.get('bvsv.refresh')).toBeNull();
  });

  it('restore returns user when refresh works', async () => {
    const { client, store } = setup((url) =>
      url.endsWith('/auth/refresh')
        ? { status: 200, body: pair(3) }
        : { status: 200, body: { user: pair(3).user, permissions: [], scope: { unitIds: [], siteIds: [] } } },
    );
    await store.set('bvsv.refresh', 'old');
    expect((await client.restore())?.username).toBe('quang');
  });

  it('withFallback uses mock for 404 and network errors, but rethrows 403', async () => {
    const r404 = setup(() => ({ status: 404 }));
    expect(await r404.client.withFallback('/roster', () => [1])).toEqual({ data: [1], mocked: true });
    const net = createApiClient({
      baseUrl: 'http://x',
      store: memoryStore(),
      fetchImpl: (async () => {
        throw new Error('down');
      }) as unknown as typeof fetch,
    });
    expect((await net.withFallback('/roster', () => 2)).mocked).toBe(true);
    const r403 = setup(() => ({ status: 403, body: { message: 'Không đủ quyền' } }));
    await expect(r403.client.withFallback('/roster', () => 1)).rejects.toThrow('Không đủ quyền');
  });

  it('uuid4 has the right shape', () =>
    expect(uuid4()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
});

describe('forced password change', () => {
  it('flags mustChangePassword from login and clears it after changing', async () => {
    const seen: boolean[] = [];
    const calls: string[] = [];
    const store = memoryStore();
    const client = createApiClient({
      baseUrl: 'http://x',
      store,
      onMustChangePassword: (v) => seen.push(v),
      fetchImpl: (async (url: string) => {
        calls.push(url);
        if (url.endsWith('/auth/login'))
          return new Response(JSON.stringify({ ...pair(1), mustChangePassword: true }), { status: 200 });
        return new Response(null, { status: 204 });
      }) as unknown as typeof fetch,
    });
    await client.login('q', 'p');
    expect(client.mustChangePassword()).toBe(true);
    await client.changePassword('old', 'newpassword1');
    expect(client.mustChangePassword()).toBe(false);
    expect(seen).toEqual([true, false]);
    expect(calls.at(-1)).toContain('/auth/change-password');
  });

  it('flags on a 403 password_change_required from any endpoint', async () => {
    const seen: boolean[] = [];
    const client = createApiClient({
      baseUrl: 'http://x',
      store: memoryStore(),
      onMustChangePassword: (v) => seen.push(v),
      fetchImpl: (async () =>
        new Response(JSON.stringify({ code: 'password_change_required', message: 'Cần đổi mật khẩu' }), {
          status: 403,
        })) as unknown as typeof fetch,
    });
    await expect(client.get('/sites')).rejects.toMatchObject({
      status: 403,
      code: 'password_change_required',
    });
    expect(seen).toEqual([true]);
  });
});

describe('register', () => {
  it('posts cccd/phone/password without a token and returns the username', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const client = createApiClient({
      baseUrl: 'http://x',
      store: memoryStore(),
      fetchImpl: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ username: '0900000111', message: 'ok' }), { status: 201 });
      }) as unknown as typeof fetch,
    });
    const r = await client.register('0123 4567 8901', '0900000111', 'matkhau123');
    expect(r.username).toBe('0900000111');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      cccd: '012345678901',
      phone: '0900000111',
      password: 'matkhau123',
    });
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBeUndefined();
  });
  it('surfaces register_failed and too_many_attempts codes', async () => {
    const mk = (status: number, code: string) =>
      createApiClient({
        baseUrl: 'http://x',
        store: memoryStore(),
        fetchImpl: (async () =>
          new Response(JSON.stringify({ code, message: 'm' }), { status })) as unknown as typeof fetch,
      });
    await expect(mk(400, 'register_failed').register('a', 'b', 'c')).rejects.toMatchObject({
      code: 'register_failed',
    });
    await expect(mk(429, 'too_many_attempts').register('a', 'b', 'c')).rejects.toMatchObject({ status: 429 });
  });
});
