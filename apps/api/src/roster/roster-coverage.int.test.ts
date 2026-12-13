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

describe.skipIf(!hasDb)('roster coverage (real DB)', () => {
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
  const http = () => request(app.getHttpServer());
  const get = async (u: string, url: string) =>
    http()
      .get(url)
      .set(await auth(u));
  const post = async (u: string, url: string, body: object) =>
    http()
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

  it('sums staffing need over posts and counts assigned people per site x day x shift', async () => {
    const shift = await fx.db.shiftTemplate.create({
      data: {
        code: 'COV-D',
        name: 'Ca ngày COV',
        startTime: '06:00',
        endTime: '18:00',
        paidHours: 12,
        workUnits: 1.5,
        checkinFrom: '05:30',
        checkinTo: '06:30',
        checkoutFrom: '17:30',
        checkoutTo: '18:30',
      },
    });
    const p1 = await fx.db.post.create({ data: { siteId: id('s1'), name: 'COV cổng' } });
    const p2 = await fx.db.post.create({ data: { siteId: id('s1'), name: 'COV kho' } });
    for (const [p, h] of [
      [p1.id, 1],
      [p2.id, 2],
    ] as const)
      await fx.db.postRequirement.create({
        data: {
          postId: p,
          shiftTemplateId: shift.id,
          weekdays: [1, 2, 3, 4, 5, 6, 7],
          headcount: h,
          fromDate: new Date('2099-01-01'),
        },
      });
    const r = await post('hr1', '/roster', {
      entries: [
        {
          workDate: '2099-01-05',
          siteId: id('s1'),
          postId: p1.id,
          shiftTemplateId: shift.id,
          employeeId: id('e1'),
        },
        {
          workDate: '2099-01-05',
          siteId: id('s1'),
          postId: p2.id,
          shiftTemplateId: shift.id,
          employeeId: id('e2'),
        },
      ],
    });
    expect(r.status).toBe(201);
    const res = await get('hr1', '/roster/coverage?from=2099-01-04&to=2099-01-06&pageSize=100');
    expect(res.status).toBe(200);
    const cov = res.body.coverage[id('s1')];
    expect(cov['2099-01-05'][shift.id]).toEqual([3, 2]);
    expect(cov['2099-01-04'][shift.id]).toEqual([3, 0]);
    expect(res.body.items.some((s: { id: string }) => s.id === id('s1'))).toBe(true);
  });
});
