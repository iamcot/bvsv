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

describe.skipIf(!hasDb)('contract reports (real DB)', () => {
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
    expect(t.status).toBe(201);
    fx.ids.t24 = t.body.id;
    const b = await post('hr1', '/customer-branches', {
      customerId: id('acb'),
      code: 'ACB-HS',
      name: 'Hội sở ACB',
      kind: 'head_office',
    });
    expect(b.status).toBe(201);
    fx.ids.acbHs = b.body.id;
    const sh = await fx.db.shiftTemplate.create({
      data: {
        code: 'CR-DAY',
        name: 'Ca ngày CR',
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
    fx.ids.shift = sh.id;
    fx.ids.post = (await fx.db.post.create({ data: { siteId: id('s1'), name: 'Cổng CR' } })).id;
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  const line = (quantity: number, unitPrice: number, extra: object = {}) => ({
    siteId: id('s1'),
    postId: id('post'),
    shiftTemplateId: id('shift'),
    positionName: 'Cổng CR',
    serviceTypeId: id('t24'),
    quantity,
    unitPrice,
    ...extra,
  });

  it('runs every report, scoped, with xlsx export', async () => {
    const c = await post('hr1', '/contracts', {
      number: 'HD-RP-1',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      status: 'active',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      vatPercent: 8,
      lines: [line(2, 10_000_000)],
    });
    expect(c.status).toBe(201);
    const original = c.body.lines[0].id as string;
    const a = await post('hr1', `/contracts/${c.body.id}/amendments`, {
      number: 'PL-RP-1',
      kind: 'change_price',
      effectiveFrom: '2026-07-01',
      closeLineIds: [original],
      newLines: [line(2, 11_000_000)],
    });
    expect(a.status).toBe(201);

    const rep = async (u: string, t: string, qs = '') =>
      get(u, `/contract-reports/${t}?date=2026-12-10${qs}`);
    const exp = await rep('hr1', 'expiring');
    expect(exp.status).toBe(200);
    expect(exp.body.rows.find((r: { number: string }) => r.number === 'HD-RP-1')).toMatchObject({
      daysLeft: 21,
      monthly: 22_000_000,
    });

    const cust = await rep('hr1', 'by-customer');
    expect(cust.body.rows.find((r: { name: string }) => r.name.length)).toBeTruthy();
    expect((await rep('hr1', 'by-branch')).status).toBe(200);
    const all = await rep('hr1', 'all');
    expect(all.body.rows.find((r: { number: string }) => r.number === 'HD-RP-1')).toMatchObject({
      exVat: 22_000_000,
      vat: 1_760_000,
      amendments: 1,
    });

    const g = await rep('hr1', 'guards');
    expect(g.body.rows.find((r: { contract: string }) => r.contract === 'HD-RP-1')).toMatchObject({
      required: 2,
      rostered: 0,
      diff: -2,
    });

    const am = await rep('hr1', 'amendments', '&from=2026-01-01&to=2026-12-31');
    expect(am.body.rows[0]).toMatchObject({
      number: 'PL-RP-1',
      before: 20_000_000,
      after: 22_000_000,
      delta: 2_000_000,
    });

    // ngoài phạm vi: chỉ huy mục tiêu không có quyền, hr ở nhánh khác không thấy
    expect((await rep('sc4', 'all')).status).toBe(403);

    const x = await http()
      .get('/contract-reports/all?date=2026-12-10&format=xlsx')
      .set(await auth('hr1'))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (d: Buffer) => chunks.push(d));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(x.status).toBe(200);
    expect(x.headers['content-type']).toContain('spreadsheetml');
    expect((x.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    expect((await rep('hr1', 'nope')).status).toBe(404);
  });
});
