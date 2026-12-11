import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../common/app-setup.js';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';
import { Clock } from '../common/clock.js';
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
class TestClock extends Clock {
  t = new Date('2026-12-10T05:00:00Z'); // 12:00 giờ VN, Thứ Năm
  override now() {
    return this.t;
  }
}
const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe.skipIf(!hasDb)('reports: summary by scope (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const tokens = new Map<string, string>();
  const id = (k: string) => fx.ids[k] as string;
  const get = async (u: string, url: string, status: number) => {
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
    return request(app.getHttpServer())
      .get(url)
      .set({ Authorization: `Bearer ${tokens.get(u)}` })
      .expect(status);
  };

  beforeAll(async () => {
    fx = await seedFixture();
    const { db } = fx;
    const shift = await db.shiftTemplate.create({
      data: {
        code: 'NGAY12',
        name: 'Ngày 12h',
        startTime: '07:00',
        endTime: '19:00',
        paidHours: 12,
        workUnits: 1.5,
        checkinFrom: '06:00',
        checkinTo: '08:00',
        checkoutFrom: '18:30',
        checkoutTo: '20:30',
      },
    });
    const p1 = await db.post.create({ data: { siteId: id('s1'), name: 'Cổng' } });
    const p3 = await db.post.create({ data: { siteId: id('s3'), name: 'Cổng' } });
    for (const p of [p1, p3])
      await db.postRequirement.create({
        data: {
          postId: p.id,
          shiftTemplateId: shift.id,
          weekdays: [1, 2, 3, 4, 5, 6, 7],
          headcount: 2,
          fromDate: d('2026-01-01'),
        },
      });
    const day = (emp: string, site: string, date: string, status: 'ok' | 'absent', units: number) =>
      db.attendanceDay.create({
        data: {
          employeeId: id(emp),
          siteId: id(site),
          shiftTemplateId: shift.id,
          workDate: d(date),
          status,
          workUnits: units,
          computedAt: new Date(),
        },
      });
    await day('e1', 's1', '2026-12-09', 'ok', 1.5);
    await day('e2', 's1', '2026-12-09', 'absent', 0);
    await day('e3', 's3', '2026-12-09', 'ok', 1.5);
    await day('e5', 's3', '2026-12-09', 'ok', 1.5);
    await db.alert.create({
      data: { kind: 'post_gap', siteId: id('s1'), postId: p1.id, workDate: d('2026-12-09'), gapMinutes: 40 },
    });
    await db.dispatch.deleteMany({}); // bỏ lệnh mẫu của fixture (theo giờ thật)
    await db.dispatch.create({
      data: {
        employeeId: id('e5'),
        toSiteId: id('s3'),
        fromAt: new Date('2026-12-09T00:00:00Z'),
        toAt: new Date('2026-12-09T12:00:00Z'),
        status: 'active',
        requestedBy: 'x',
      },
    });

    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AUTH_CONFIG)
      .useValue(cfg)
      .overrideProvider(KV)
      .useValue(new MemoryKv())
      .overrideProvider(Clock)
      .useValue(new TestClock())
      .compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
    await fx?.db.$disconnect();
    await closePrisma();
  });

  const url = '/reports/summary?from=2026-12-09&to=2026-12-11';

  it('leadership sees every site; totals add up', async () => {
    const r = await get('lead', url, 200);
    expect(r.body.bySite).toHaveLength(4);
    // 09/12 và 10/12 (hôm nay) có định biên ở s1 và s3; 11/12 là ngày mai.
    expect(r.body.totals.required).toBe(8);
    expect(r.body.totals.filled).toBe(3);
    expect(r.body.totals.workUnits).toBe(4.5);
    expect(r.body.totals.gapAlerts).toBe(1);
    expect(r.body.totals.dispatches).toBe(1);
    const d9 = r.body.byDay.find((x: { date: string }) => x.date === '2026-12-09');
    expect([d9.required, d9.filled, d9.rate]).toEqual([4, 3, 0.75]);
    expect(r.body.options.units.map((u: { code: string }) => u.code).sort()).toEqual([
      'cn1',
      'cn2',
      'cn3',
      'mb',
      'mn',
    ]);
  });

  it('filters by region subtree and by site', async () => {
    const mb = await get('lead', `${url}&orgUnitId=${id('mb')}`, 200);
    expect(mb.body.bySite.map((s: { code: string }) => s.code).sort()).toEqual(['s1', 's2', 's3']);
    const s3 = await get('lead', `${url}&siteId=${id('s3')}`, 200);
    expect(s3.body.bySite).toHaveLength(1);
    expect(s3.body.totals.dispatches).toBe(1);
    expect(s3.body.totals.gapAlerts).toBe(0);
  });

  it('branch admin only sees own sites; other sites are 404', async () => {
    const r = await get('hr1', url, 200);
    expect(r.body.bySite.map((s: { code: string }) => s.code).sort()).toEqual(['s1', 's2']);
    expect(r.body.totals.dispatches).toBe(0);
    expect(r.body.options.sites).toHaveLength(2);
    await get('hr1', `${url}&siteId=${id('s3')}`, 404);
  });

  it('rejects roles without reports.read and bad ranges', async () => {
    await get('acct', url, 403);
    await get('lead', '/reports/summary?from=2026-01-01&to=2026-12-31', 400);
  });
});
