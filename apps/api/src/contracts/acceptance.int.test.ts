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

describe.skipIf(!hasDb)('acceptance (real DB)', () => {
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
    fx.ids.shift = (
      await fx.db.shiftTemplate.create({
        data: {
          code: 'ACC-D',
          name: 'Ca ngày AC',
          startTime: '06:00',
          endTime: '18:00',
          paidHours: 12,
          workUnits: 1.5,
          checkinFrom: '05:30',
          checkinTo: '06:30',
          checkoutFrom: '17:30',
          checkoutTo: '18:30',
        },
      })
    ).id;
    fx.ids.post = (await fx.db.post.create({ data: { siteId: id('s1'), name: 'Cổng AC' } })).id;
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

  const vn = (d: number, h: number, m = 0) => new Date(Date.UTC(2026, 10, d, h - 7, m));
  const pdf = Buffer.from('%PDF-1.4\n%fake\n');

  it('computes hours from locked days, blocks on unlocked days, then runs the whole flow', async () => {
    const c = await post('hr1', '/contracts', {
      number: 'HD-NT-1',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      status: 'active',
      startDate: '2026-01-01',
      endDate: '2027-12-31',
      vatPercent: 8,
      lines: [
        {
          siteId: id('s1'),
          postId: id('post'),
          positionName: 'Cổng AC',
          serviceTypeId: id('t24'),
          quantity: 1,
          unitPrice: 30_000_000,
        },
      ],
    });
    expect(c.status).toBe(201);
    const cid = c.body.id as string;
    const day = new Date('2026-11-10T00:00:00Z');
    const mk = async (emp: string, inAt: Date, outAt: Date) => {
      const re = await fx.db.rosterEntry.create({
        data: {
          workDate: day,
          siteId: id('s1'),
          postId: id('post'),
          shiftTemplateId: id('shift'),
          employeeId: id(emp),
        },
      });
      await fx.db.attendanceDay.create({
        data: {
          employeeId: id(emp),
          workDate: day,
          rosterEntryId: re.id,
          siteId: id('s1'),
          shiftTemplateId: id('shift'),
          inAt,
          outAt,
          workedMinutes: 600,
          status: 'ok',
          computedAt: new Date(),
        },
      });
    };
    await mk('e1', vn(10, 6), vn(10, 18));
    await mk('e2', vn(10, 17), vn(10, 23)); // chồng 1 giờ với ca trước

    const p1 = await post('hr1', '/acceptances', { contractId: cid, siteId: id('s1'), month: '2026-11' });
    expect(p1.status).toBe(200);
    expect(p1.body.unlockedDays).toBe(2);
    expect((await post('hr1', `/acceptances/${p1.body.id}/approve`, {})).status).toBe(409);

    await fx.db.attendanceDay.updateMany({ data: { lockedAt: new Date() } });
    const p2 = await post('hr1', '/acceptances', { contractId: cid, siteId: id('s1'), month: '2026-11' });
    expect(p2.body.id).toBe(p1.body.id);
    expect(p2.body).toMatchObject({ requiredHours: 720, actualHours: 17, unlockedDays: 0, amount: 708_333 });
    expect(p2.body.vatAmount).toBe(Math.round((708_333 * 8) / 100));

    const ap = await post('hr1', `/acceptances/${p1.body.id}/approve`, {});
    expect(ap.status).toBe(200);
    expect(ap.body.status).toBe('approved');
    expect(
      (await post('hr1', '/acceptances', { contractId: cid, siteId: id('s1'), month: '2026-11' })).status,
    ).toBe(409);
    expect((await post('hr1', `/acceptances/${p1.body.id}/confirm`, {})).status).toBe(409); // chưa có bằng chứng

    const up = await http()
      .post(`/acceptances/${p1.body.id}/proof?name=bb.pdf`)
      .set(await auth('hr1'))
      .set('Content-Type', 'application/pdf')
      .send(pdf);
    expect(up.status).toBe(200);
    expect(up.body.hasProof).toBe(true);
    const cf = await post('hr1', `/acceptances/${p1.body.id}/confirm`, {});
    expect(cf.body.status).toBe('confirmed');
    const sent = await post('hr1', `/acceptances/${p1.body.id}/send`, {});
    expect(sent.body.status).toBe('sent');
    expect((await post('hr1', `/acceptances/${p1.body.id}/reopen`, {})).status).toBe(409);

    const dl = await get('acct', `/acceptances/${p1.body.id}/proof`);
    expect(dl.status).toBe(200);
    expect(
      (await post('acct', '/acceptances', { contractId: cid, siteId: id('s1'), month: '2026-11' })).status,
    ).toBe(403);
    expect((await get('sc4', `/acceptances/${p1.body.id}`)).status).toBe(403);

    const list = await get('hr1', `/acceptances?month=2026-11&contractId=${cid}`);
    expect(list.body.rows[0]).toMatchObject({ status: 'sent', contractNumber: 'HD-NT-1' });
    expect((await get('hr1', '/acceptances?month=2026-13')).status).toBe(400);
  });
  it('bills a line flagged fullByContract in full without any roster or attendance', async () => {
    const mkLine = (fullByContract: boolean) => ({
      siteId: id('s1'),
      positionName: 'Vị trí hoa hồng',
      serviceTypeId: id('t24'),
      quantity: 1,
      unitPrice: 10_000_000,
      fullByContract,
    });
    const make = async (number: string, full: boolean) =>
      (
        await post('hr1', '/contracts', {
          number,
          customerId: id('acb'),
          orgUnitId: id('cn1'),
          status: 'active',
          startDate: '2026-01-01',
          endDate: '2027-12-31',
          vatPercent: 8,
          lines: [mkLine(full)],
        })
      ).body.id as string;
    const off = await make('HD-NT-FULL0', false);
    const on = await make('HD-NT-FULL1', true);
    const r0 = await post('hr1', '/acceptances', { contractId: off, siteId: id('s1'), month: '2026-12' });
    expect(r0.body).toMatchObject({ requiredHours: 744, actualHours: 0, amount: 0 });
    const r1 = await post('hr1', '/acceptances', { contractId: on, siteId: id('s1'), month: '2026-12' });
    expect(r1.body).toMatchObject({ requiredHours: 744, actualHours: 744, amount: 10_000_000 });
    expect(r1.body.detail.lines[0].fullByContract).toBe(true);
  });
});
