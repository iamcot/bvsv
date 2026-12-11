import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

describe.skipIf(!hasDb)('rules, delegations, logs (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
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
  const call = async (m: 'get' | 'post' | 'put' | 'delete', u: string, url: string, body?: object) => {
    const agent = request(app.getHttpServer());
    const r = agent[m](url).set(await auth(u));
    return body ? r.send(body) : r;
  };
  const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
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
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  it('shows roles with their permissions', async () => {
    const r = await call('get', 'hrhead', '/roles');
    expect(r.status).toBe(200);
    const hr = r.body.find((x: { code: string }) => x.code === 'hr_branch');
    expect(hr.permissions).toContain('requests.approve');
  });

  it('rules: defaults, validated update, audited, permission checked', async () => {
    expect((await call('get', 'hr1', '/rules')).status).toBe(403);
    const d = await call('get', 'hrhead', '/rules');
    expect(d.body).toMatchObject({ toleranceMin: 5, requestMaxAgeDays: 3 });
    expect((await call('put', 'hrhead', '/rules', { ...d.body, toleranceMin: 999 })).status).toBe(400);
    const ok = await call('put', 'hrhead', '/rules', { ...d.body, toleranceMin: 10 });
    expect(ok.status).toBe(200);
    expect((await call('get', 'hrhead', '/rules')).body.toleranceMin).toBe(10);
    expect((await call('put', 'hrhead', '/rules', d.body)).status).toBe(200);

    expect((await call('get', 'hrhead', '/audit-logs')).status).toBe(403);
    const log = await call('get', 'admin', '/audit-logs?action=rules.');
    expect(log.status).toBe(200);
    expect(log.body.items.length).toBeGreaterThanOrEqual(2);
    expect(log.body.items[0].actor.username).toBe('hrhead');
    expect((await call('post', 'admin', '/audit-logs/verify')).body.ok).toBe(true);
    expect((await call('get', 'admin', '/access-logs')).status).toBe(200);
  });

  it('delegation grants scope to the delegate, can be revoked, and refreshes the scope cache', async () => {
    const sites = async () =>
      ((await call('get', 'sc4', '/sites')).body.items as { id: string }[]).map((s) => s.id);
    expect(await sites()).not.toContain(id('s1'));

    expect((await call('post', 'sc4', '/delegations', { toUsername: 'hr1', toAt: inHours(2) })).status).toBe(
      403,
    );
    const bad = await call('post', 'hr1', '/delegations', { toUsername: 'hr1', toAt: inHours(2) });
    expect(bad.status).toBe(400);
    const past = await call('post', 'hr1', '/delegations', { toUsername: 'sc4', toAt: inHours(-1) });
    expect(past.status).toBe(400);
    const long = await call('post', 'hr1', '/delegations', { toUsername: 'sc4', toAt: inHours(24 * 100) });
    expect(long.status).toBe(400);

    const made = await call('post', 'hr1', '/delegations', {
      toUsername: 'sc4',
      toAt: inHours(2),
      reason: 'Nghỉ phép',
    });
    expect(made.status).toBe(201);
    expect(made.body.status).toBe('active');
    expect(await sites()).toContain(id('s1'));
    expect((await call('post', 'hr1', '/delegations', { toUsername: 'sc4', toAt: inHours(1) })).status).toBe(
      409,
    );

    // người không liên quan không thấy, người nhận thấy
    expect((await call('get', 'hrhead', '/delegations')).body.total).toBe(0);
    expect((await call('get', 'sc4', '/delegations')).status).toBe(403);
    expect((await call('get', 'hr1', '/delegations')).body.total).toBe(1);
    expect((await call('delete', 'lead', `/delegations/${made.body.id}`)).status).toBe(403);

    expect((await call('delete', 'hr1', `/delegations/${made.body.id}`)).status).toBe(200);
    expect(await sites()).not.toContain(id('s1'));
    const ended = await call('get', 'hr1', '/delegations?status=ended');
    expect(ended.body.total).toBe(1);

    const future = await call('post', 'hr1', '/delegations', {
      toUsername: 'sc4',
      fromAt: inHours(5),
      toAt: inHours(9),
    });
    expect(future.body.status).toBe('upcoming');
    expect((await call('delete', 'hr1', `/delegations/${future.body.id}`)).status).toBe(200);
    expect((await call('get', 'hr1', '/delegations')).body.total).toBe(1);
  });
});
