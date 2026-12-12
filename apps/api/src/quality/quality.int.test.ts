import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { remindUnresolvedComplaints } from '@bvsv/core';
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

describe.skipIf(!hasDb)('quality cases (real DB)', () => {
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
  const get = async (u: string, url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set(await auth(u));
  const post = async (u: string, url: string, body: object = {}) =>
    request(app.getHttpServer())
      .post(url)
      .set(await auth(u))
      .send(body);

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

  it('tracks a complaint, reminds once when stale, closes; scope enforced', async () => {
    const c = await post('hr1', '/quality/complaints', {
      siteId: id('s1'),
      receivedOn: '2026-12-10',
      content: 'Bảo vệ ngủ gật ca đêm',
      severity: 'major',
    });
    expect(c.status).toBe(201);
    expect(c.body.status).toBe('open');
    expect(
      (await post('hr1', '/quality/complaints', { siteId: id('s3'), receivedOn: '2026-12-10', content: 'x' }))
        .status,
    ).toBe(404);
    const created = await fx.db.customerComplaint.findUniqueOrThrow({ where: { id: c.body.id } });
    const base = created.createdAt.getTime();
    expect(await remindUnresolvedComplaints(fx.db, new Date(base + 3600_000))).toBe(0);
    expect(await remindUnresolvedComplaints(fx.db, new Date(base + 25 * 3600_000))).toBe(1);
    expect(await remindUnresolvedComplaints(fx.db, new Date(base + 48 * 3600_000))).toBe(0);
    const other = await fx.db.customerComplaint.create({
      data: {
        siteId: id('s3'),
        receivedOn: new Date('2026-12-10T00:00:00Z'),
        content: 'x',
        createdBy: id('u_admin'),
      },
    });
    expect((await post('sc4', `/quality/complaints/${c.body.id}/close`, { resolution: 'x' })).status).toBe(
      403,
    ); // thiếu quyền
    expect((await post('hr1', `/quality/complaints/${other.id}/close`, { resolution: 'x' })).status).toBe(
      404,
    ); // ngoài phạm vi
    expect(
      (await post('hr1', `/quality/complaints/${c.body.id}/handle`, { note: 'Đã nhắc nhở' })).body.status,
    ).toBe('handling');
    expect((await post('hr1', `/quality/complaints/${c.body.id}/handle`, { note: 'lại' })).status).toBe(409);
    expect(
      (await post('hr1', `/quality/complaints/${c.body.id}/close`, { resolution: 'Đã phản hồi khách' })).body
        .status,
    ).toBe('closed');
    expect((await post('hr1', `/quality/complaints/${c.body.id}/close`, { resolution: 'lại' })).status).toBe(
      409,
    );
    expect((await get('hr1', '/quality/complaints?status=closed')).body.total).toBe(1);
  });

  it('records and closes a security incident and a commendation', async () => {
    const i = await post('off1', '/quality/incidents', {
      siteId: id('s1'),
      occurredAt: '2026-12-10T15:30:00.000Z',
      category: 'theft',
      description: 'Mất xe đạp tại bãi',
    });
    expect(i.status).toBe(201);
    expect((await post('off1', `/quality/incidents/${i.body.id}/close`, { resolution: 'x' })).status).toBe(
      403,
    );
    expect(
      (await post('hr1', `/quality/incidents/${i.body.id}/close`, { resolution: 'Đã báo công an' })).body
        .status,
    ).toBe('closed');
    const k = await post('hr1', '/quality/commendations', {
      siteId: id('s1'),
      awardedOn: '2026-12-11',
      title: 'Mục tiêu xuất sắc tháng',
      amount: 500000,
    });
    expect(k.status).toBe(201);
    expect((await get('hr1', '/quality/commendations')).body.items[0]).toMatchObject({
      amount: 500000,
      employeeName: null,
    });
    expect(await fx.db.auditLog.count({ where: { action: 'incident.close' } })).toBe(1);
  });
});
