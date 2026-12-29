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

describe.skipIf(!hasDb)('contract documents (real DB)', () => {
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
    const t = await post('hr1', '/service-types', { code: '24H', name: 'Bảo vệ 24/24', hoursPerDay: 24 });
    fx.ids.t24 = t.body.id;
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });
  const del = async (u: string, url: string) =>
    http()
      .delete(url)
      .set(await auth(u));

  it('uploads, lists, downloads and removes a contract document', async () => {
    const c = await post('hr1', '/contracts', {
      number: 'HD-TL-1',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      status: 'active',
      startDate: '2026-01-01',
      endDate: '2027-12-31',
      vatPercent: 8,
      lines: [
        {
          siteId: id('s1'),
          positionName: 'Cổng',
          serviceTypeId: id('t24'),
          quantity: 1,
          unitPrice: 30_000_000,
        },
      ],
    });
    const cid = c.body.id as string;
    const pdf = Buffer.from('%PDF-1.4\n%fake\n');
    const up = await http()
      .post(`/contracts/${cid}/documents?name=hop-dong.pdf`)
      .set(await auth('hr1'))
      .set('content-type', 'application/pdf')
      .send(pdf);
    expect(up.status).toBe(200);
    expect(up.body).toHaveLength(1);
    expect(up.body[0]).toMatchObject({ name: 'hop-dong.pdf', sizeBytes: pdf.length });
    // Bản scan hợp đồng thật nặng hơn 10 MB.
    const scan = Buffer.concat([pdf, Buffer.alloc(14 * 1024 * 1024)]);
    const big = await http()
      .post(`/contracts/${cid}/documents?name=scan.pdf`)
      .set(await auth('hr1'))
      .set('content-type', 'application/pdf')
      .send(scan);
    expect(big.status).toBe(200);
    expect(big.body[0].sizeBytes).toBe(scan.length);
    await del('hr1', `/contracts/${cid}/documents/${big.body[0].id}`);
    const bad = await http()
      .post(`/contracts/${cid}/documents?name=x.pdf`)
      .set(await auth('hr1'))
      .set('content-type', 'application/pdf')
      .send(Buffer.from('not a pdf'));
    expect(bad.status).toBe(422);
    const dl = await get('acct', `/contracts/${cid}/documents/${up.body[0].id}`);
    expect(dl.status).toBe(200);
    expect(
      (
        await http()
          .post(`/contracts/${cid}/documents?name=a.pdf`)
          .set(await auth('acct'))
          .set('content-type', 'application/pdf')
          .send(pdf)
      ).status,
    ).toBe(403);
    expect((await get('sc4', `/contracts/${cid}/documents`)).status).toBe(403);
    const rm = await del('hr1', `/contracts/${cid}/documents/${up.body[0].id}`);
    expect(rm.body).toHaveLength(0);
  });
});
