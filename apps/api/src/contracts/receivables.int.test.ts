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

describe.skipIf(!hasDb)('receivables (real DB)', () => {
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

  it('keeps a monthly schedule, records receipts and derives the status', async () => {
    const c = await post('hr1', '/contracts', {
      number: 'HD-PT-1',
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
    expect(c.status).toBe(201);
    const cid = c.body.id as string;
    const mk = (from: string, to: string, amount: number) =>
      post('hr1', '/receivables', { contractId: cid, periodFrom: from, periodTo: to, amount });
    const r1 = await mk('2026-11-01', '2026-11-30', 30_000_000);
    expect(r1.status).toBe(200);
    expect(r1.body).toMatchObject({ month: '2026-11', status: 'unpaid', outstanding: 30_000_000 });
    expect((await mk('2026-12-31', '2026-12-01', 1)).status).toBe(400);
    await mk('2026-12-01', '2026-12-31', 30_000_000);

    const p1 = await post('hr1', `/receivables/${r1.body.id}/receipts`, {
      amount: 10_000_000,
      receivedOn: '2026-12-05',
      voucherNo: 'UNC-1',
    });
    expect(p1.body).toMatchObject({ status: 'partial', received: 10_000_000, outstanding: 20_000_000 });
    expect((await del('hr1', `/receivables/${r1.body.id}`)).status).toBe(409);
    const p2 = await post('hr1', `/receivables/${r1.body.id}/receipts`, {
      amount: 20_000_000,
      receivedOn: '2026-12-06',
    });
    expect(p2.body.status).toBe('paid');

    const list = await get('hr1', `/receivables?contractId=${cid}`);
    expect(list.body.items).toHaveLength(2);
    expect(list.body.totals).toMatchObject({
      amount: 60_000_000,
      received: 30_000_000,
      outstanding: 30_000_000,
    });
    expect((await get('hr1', `/receivables?contractId=${cid}&status=unpaid`)).body.items).toHaveLength(1);
    expect((await get('hr1', '/receivables?month=2026-13')).status).toBe(400);

    const back = await del('hr1', `/receivables/${r1.body.id}/receipts/${p2.body.receipts[1].id}`);
    expect(back.body.status).toBe('partial');
    // không có quyền xem thì bị chặn, kế toán chỉ đọc
    expect((await get('sc4', `/receivables/${r1.body.id}`)).status).toBe(403);
    expect((await get('acct', `/receivables?contractId=${cid}`)).status).toBe(200);
    expect(
      (
        await post('acct', '/receivables', {
          contractId: cid,
          periodFrom: '2026-10-01',
          periodTo: '2026-10-31',
          amount: 1,
        })
      ).status,
    ).toBe(403);
  });
});
