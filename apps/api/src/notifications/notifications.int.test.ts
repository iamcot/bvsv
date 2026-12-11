import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { notify, setPushTransport } from '@bvsv/core';
import { AppModule } from '../app.module.js';
import { configureApp } from '../common/app-setup.js';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';
import { KV, MemoryKv } from '../common/kv.js';
import { closePrisma } from '../prisma/prisma.js';
import { hasDb, PASSWORD, seedFixture, type Fixture } from '../test-support/db-fixture.js';

const cfg: AuthConfig = {
  jwtSecret: 'test-secret-test-secret-test-secret!!',
  accessTtlSec: 86400,
  refreshTtlSec: 3600,
  maxFailedLogins: 50,
  lockoutSec: 60,
  secureCookie: false,
};

describe.skipIf(!hasDb)('notifications: bell + web push (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const sent: { endpoint: string; body: Record<string, unknown> }[] = [];
  const gone = new Set<string>();
  const tokens = new Map<string, string>();
  const id = (k: string) => fx.ids[k] as string;
  const auth = async (u: string) => {
    if (!tokens.has(u))
      tokens.set(
        u,
        (
          await request(app.getHttpServer())
            .post('/auth/login')
            .send({ username: u, password: PASSWORD })
            .expect(200)
        ).body.accessToken,
      );
    return { Authorization: `Bearer ${tokens.get(u)}` };
  };
  const post = async (u: string, url: string, body: object = {}) =>
    request(app.getHttpServer())
      .post(url)
      .set(await auth(u))
      .send(body);
  const get = async (u: string, url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set(await auth(u));
  const sub = (n: string, app = 'field') => ({
    endpoint: `https://push.example.com/send/${n}`,
    keys: { p256dh: 'BPfake-p256dh-key-xxxxxxxx', auth: 'fake-auth' },
    app,
  });

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    process.env.VAPID_PUBLIC_KEY = 'test-public-key';
    process.env.VAPID_PRIVATE_KEY = 'test-private-key';
    setPushTransport(async (s, body) => {
      if (gone.has(s.endpoint)) throw Object.assign(new Error('gone'), { statusCode: 410 });
      sent.push({ endpoint: s.endpoint, body: JSON.parse(body) as Record<string, unknown> });
    });
    fx = await seedFixture();
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(KV)
      .useValue(new MemoryKv())
      .overrideProvider(AUTH_CONFIG)
      .useValue(cfg)
      .compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
  }, 60_000);
  afterAll(async () => {
    setPushTransport(null);
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  it('exposes the public key and subscribes a browser for any signed-in user', async () => {
    const c = await get('acct', '/push/config');
    expect(c.body).toEqual({ enabled: true, publicKey: 'test-public-key' });
    // Kế toán không có quyền cảnh báo nhưng vẫn có chuông và push của mình.
    expect((await post('acct', '/push/subscribe', sub('acct'))).body).toMatchObject({ ok: true, devices: 1 });
    expect((await post('hr1', '/push/subscribe', sub('hr1', 'admin'))).body.devices).toBe(1);
    await post('hr1', '/push/subscribe', { endpoint: 'not a url', keys: {} }).then((r) =>
      expect(r.status).toBe(400),
    );
    expect((await post('acct', '/push/status', { endpoint: sub('acct').endpoint })).body).toMatchObject({
      enabled: true,
      devices: 1,
      thisDevice: true,
    });
  });

  it('test push reaches the device with the readable text', async () => {
    const r = await post('acct', '/push/test');
    expect(r.status).toBe(200);
    expect(r.body.push).toMatchObject({ sent: 1, removed: 0 });
    expect(sent.at(-1)).toMatchObject({
      endpoint: sub('acct').endpoint,
      body: { title: 'Thông báo thử', url: '/', tag: 'test' },
    });
    expect((await get('acct', '/notifications/unread-count')).body).toEqual({ unread: 1 });
  });

  it('notify() writes the bell row with names and pushes with the link of the device interface', async () => {
    const res = await notify(
      fx.db,
      [id('u_hr1'), id('u_hr1')],
      {
        kind: 'alert',
        alertId: 'a-1',
        alertKind: 'post_gap',
        siteId: id('s1'),
        expected: 2,
        actual: 1,
        level: 1,
      },
      { awaitPush: true },
    );
    expect(res).toMatchObject({ sent: 1 });
    const rows = await get('hr1', '/notifications');
    expect(rows.body).toHaveLength(1);
    expect(rows.body[0].payload.siteName).toBeTruthy();
    expect(sent.at(-1)!.body).toMatchObject({ url: '/quan-tri/canh-bao', tag: 'alert-a-1' });
    expect(String(sent.at(-1)!.body.title)).toContain('Thủng vị trí · ');
  });

  it('a device moves to the account that subscribes it; expired devices are dropped', async () => {
    // Cùng trình duyệt, người khác đăng nhập và bật: thiết bị chuyển chủ.
    await post('off1', '/push/subscribe', sub('acct'));
    expect(await fx.db.pushSubscription.count({ where: { userId: id('u_acct') } })).toBe(0);
    gone.add(sub('acct').endpoint);
    const r = await notify(fx.db, [id('u_off1')], { kind: 'test' }, { awaitPush: true });
    expect(r).toMatchObject({ sent: 0, removed: 1 });
    expect(await fx.db.pushSubscription.count({ where: { userId: id('u_off1') } })).toBe(0);
  });

  it('read, read-all and unsubscribe are per user', async () => {
    const mine = (await get('acct', '/notifications?unread=true')).body;
    expect((await post('hr1', `/notifications/${mine[0].id}/read`)).body.updated).toBe(0);
    expect((await post('acct', '/notifications/read-all')).body.updated).toBe(1);
    expect((await get('acct', '/notifications/unread-count')).body.unread).toBe(0);
    expect((await post('acct', '/push/unsubscribe', { endpoint: sub('hr1').endpoint })).body.removed).toBe(0);
    expect((await post('hr1', '/push/unsubscribe', { endpoint: sub('hr1').endpoint })).body.removed).toBe(1);
  });
});
