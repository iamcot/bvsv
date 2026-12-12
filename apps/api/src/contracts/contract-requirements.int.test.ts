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

describe.skipIf(!hasDb)('contract → định biên (real DB)', () => {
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
  const patch = async (u: string, url: string, body: object) =>
    http()
      .patch(url)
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
  const reqs = () =>
    fx.db.postRequirement.findMany({ where: { postId: id('post') }, orderBy: { fromDate: 'asc' } });
  const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

  it('generates requirements from lines and follows amendments', async () => {
    const c = await post('hr1', '/contracts', {
      number: 'HD-CR-1',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      status: 'active',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      lines: [line(2, 10_000_000), { ...line(1, 5_000_000), postId: null, positionName: 'Chưa có vị trí' }],
    });
    expect(c.status).toBe(201);
    // Dòng chưa có vị trí gác: tự tạo vị trí theo tên rồi sinh định biên (không còn bỏ qua).
    expect(c.body.requirementSync).toMatchObject({ created: 2, postsCreated: 1 });
    expect(c.body.requirementSync.skipped).toHaveLength(0);
    let r = await reqs();
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ headcount: 2, weekdays: [1, 2, 3, 4, 5, 6, 7] });
    expect(day(r[0]!.toDate)).toBe('2026-12-31');

    const original = c.body.lines.find((l: { positionName: string }) => l.positionName === 'Cổng CR')
      .id as string;
    const a = await post('hr1', `/contracts/${c.body.id}/amendments`, {
      number: 'PL-CR-1',
      kind: 'change_quantity',
      effectiveFrom: '2026-07-01',
      closeLineIds: [original],
      newLines: [line(3, 10_000_000)],
    });
    expect(a.status).toBe(201);
    r = await reqs();
    expect(r.map((x) => [x.headcount, day(x.fromDate), day(x.toDate)])).toEqual([
      [2, '2026-01-01', '2026-06-30'],
      [3, '2026-07-01', '2026-12-31'],
    ]);

    const ext = await post('hr1', `/contracts/${c.body.id}/amendments`, {
      number: 'PL-CR-2',
      kind: 'extend',
      effectiveFrom: '2026-12-01',
      newEndDate: '2027-06-30',
    });
    expect(ext.status).toBe(201);
    r = await reqs();
    expect(day(r[1]!.toDate)).toBe('2027-06-30');

    const st = await get('hr1', `/contracts/${c.body.id}/staffing?date=2026-08-01`);
    expect(st.status).toBe(200);
    const row = st.body.rows.find((x: { positionName: string }) => x.positionName === 'Cổng CR');
    expect(row).toMatchObject({ required: 3, rostered: 0, diff: -3, state: 'synced' });
    expect(
      st.body.rows.find((x: { positionName: string }) => x.positionName === 'Chưa có vị trí'),
    ).toMatchObject({ state: 'synced', required: 1 });

    // đồng bộ lại không đổi gì
    const again = await post('hr1', `/contracts/${c.body.id}/sync-requirements`, {});
    expect(again.status).toBe(200);
    expect(await reqs()).toHaveLength(2);

    // thanh lý: định biên đóng từ hôm nay
    const t = await patch('hr1', `/contracts/${c.body.id}`, { status: 'terminated' });
    expect(t.status).toBe(200);
    const after = await reqs();
    for (const x of after) expect(day(x.toDate)! <= day(new Date())!).toBe(true);
  });

  it('does not overwrite a manual requirement that clashes', async () => {
    await fx.db.postRequirement.deleteMany({ where: { postId: id('post') } });
    await fx.db.postRequirement.create({
      data: {
        postId: id('post'),
        shiftTemplateId: id('shift'),
        weekdays: [1, 2, 3],
        headcount: 9,
        fromDate: new Date('2027-01-01'),
        toDate: null,
      },
    });
    const c = await post('hr1', '/contracts', {
      number: 'HD-CR-2',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      status: 'active',
      startDate: '2027-01-01',
      endDate: '2027-12-31',
      lines: [line(2, 1_000_000)],
    });
    expect(c.status).toBe(201);
    expect(c.body.requirementSync.created).toBe(0);
    expect(c.body.requirementSync.skipped[0].reason).toMatch(/Trùng/);
    expect((await reqs())[0]).toMatchObject({ headcount: 9 });
  });
});
