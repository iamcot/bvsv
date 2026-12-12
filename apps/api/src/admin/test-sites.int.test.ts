import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../common/app-setup.js';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';
import { KV, MemoryKv } from '../common/kv.js';
import { resetTestModeCache, scanMissingCheckout } from '@bvsv/core';
import { closePrisma } from '../prisma/prisma.js';
import { hasDb, PASSWORD, seedFixture, type Fixture } from '../test-support/db-fixture.js';
import { TestResetService } from './test-reset.service.js';

const cfg: AuthConfig = {
  jwtSecret: 'test-secret-test-secret-test-secret!!',
  accessTtlSec: 86400,
  refreshTtlSec: 3600,
  maxFailedLogins: 50,
  lockoutSec: 60,
  secureCookie: false,
};

describe.skipIf(!hasDb)('test sites (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const id = (k: string) => fx.ids[k] as string;
  let token = '';
  const h = () => ({ Authorization: `Bearer ${token}` });
  const post = (url: string, body: object = {}) => request(app.getHttpServer()).post(url).set(h()).send(body);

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
    app.get(TestResetService).backup = async () => undefined;
    token = (
      await request(app.getHttpServer()).post('/auth/login').send({ username: 'admin', password: PASSWORD })
    ).body.accessToken;
    const shift = await fx.db.shiftTemplate.create({
      data: {
        code: 'T8',
        name: 'T8',
        startTime: '07:00',
        endTime: '15:00',
        paidHours: 8,
        workUnits: 1,
        checkinFrom: '06:00',
        checkinTo: '08:00',
        checkoutFrom: '14:30',
        checkoutTo: '16:00',
      },
    });
    fx.ids.shift = shift.id;
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  const day = new Date('2026-12-10T00:00:00Z');
  const seedOps = async (site: string, emp: string) => {
    const r = await fx.db.rosterEntry.create({
      data: { employeeId: id(emp), siteId: id(site), shiftTemplateId: id('shift'), workDate: day },
    });
    await fx.db.attendanceEvent.create({
      data: {
        employeeId: id(emp),
        siteId: id(site),
        rosterEntryId: r.id,
        kind: 'in',
        method: 'manual',
        serverAt: new Date('2026-12-10T00:05:00Z'),
        actorUserId: id('u_off1'),
        idempotencyKey: `k-${site}-${emp}-xxxxxxxxxx`,
      },
    });
    await fx.db.attendanceDay.create({
      data: {
        employeeId: id(emp),
        workDate: day,
        rosterEntryId: r.id,
        siteId: id(site),
        shiftTemplateId: id('shift'),
        workedMinutes: 480,
        status: 'ok',
        computedAt: new Date(),
      },
    });
    await fx.db.alert.create({ data: { kind: 'post_gap', siteId: id(site), workDate: day } });
  };

  it('only an admin can use it, and a real site keeps its append-only guard', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'hr1', password: PASSWORD })
      .then(async (r) => {
        await request(app.getHttpServer())
          .post(`/admin/test-sites/${id('s2')}/enable`)
          .set({ Authorization: `Bearer ${r.body.accessToken}` })
          .expect(403);
      });
    await seedOps('s2', 'e2');
    await expect(
      fx.db.$executeRawUnsafe('DELETE FROM attendance_events WHERE site_id = ?', id('s2')),
    ).rejects.toThrow(/append-only/);
  });

  it('keeps test sites out of reports unless an admin asks to include them', async () => {
    await post(`/admin/test-sites/${id('s3')}/enable`).expect(200);
    const q = '/reports/summary?from=2026-12-10&to=2026-12-10';
    const sites = async (extra = '') =>
      JSON.stringify(
        (
          await request(app.getHttpServer())
            .get(q + extra)
            .set(h())
            .expect(200)
        ).body,
      );
    expect(await sites('&includeTest=1')).toContain('Mục tiêu s3');
    expect(await sites()).not.toContain('Mục tiêu s3');
    expect(await sites()).toContain('Mục tiêu s2');
    await post(`/admin/test-sites/${id('s3')}/disable`).expect(200);
    expect(await sites()).toContain('Mục tiêu s3');
  });

  it('purges every test row of a test site, nothing of other sites, and blocks switching off before that', async () => {
    await seedOps('s1', 'e1');
    await post(`/admin/test-sites/${id('s1')}/enable`).expect(200);
    const list = (await request(app.getHttpServer()).get('/admin/test-sites').set(h()).expect(200)).body;
    expect(list).toHaveLength(1);
    expect(list[0].total).toBeGreaterThan(3);

    await post(`/admin/test-sites/${id('s1')}/disable`).expect(409);
    await post(`/admin/test-sites/${id('s1')}/purge`, { confirm: 'nope' }).expect(409);
    const out = (await post(`/admin/test-sites/${id('s1')}/purge`, { confirm: 's1' }).expect(200)).body;
    expect(out.deleted.attendance_events).toBe(1);

    const w = { siteId: id('s1') };
    expect(await fx.db.attendanceEvent.count({ where: w })).toBe(0);
    expect(await fx.db.attendanceDay.count({ where: w })).toBe(0);
    expect(await fx.db.rosterEntry.count({ where: w })).toBe(0);
    expect(await fx.db.alert.count({ where: w })).toBe(0);
    expect(await fx.db.dispatch.count({ where: { toSiteId: id('s1') } })).toBe(0);
    // mục tiêu thật không bị đụng
    expect(await fx.db.attendanceEvent.count({ where: { siteId: id('s2') } })).toBe(1);
    expect(await fx.db.rosterEntry.count({ where: { siteId: id('s2') } })).toBe(1);
    // nhật ký vết còn
    expect(await fx.db.auditLog.count({ where: { action: 'test_site.purge' } })).toBe(1);

    await post(`/admin/test-sites/${id('s1')}/disable`).expect(200);
    expect((await fx.db.site.findUnique({ where: { id: id('s1') } }))?.isTest).toBe(false);
    await post(`/admin/test-sites/${id('s1')}/purge`, { confirm: 's1' }).expect(409); // không còn là mục tiêu thử
  });

  it('purges the data of a test employee only, keeps the profile and other people', async () => {
    await seedOps('s2', 'e3');
    const before = await fx.db.attendanceEvent.count({ where: { siteId: id('s2') } });
    await post(`/admin/test-employees/${id('e3')}/enable`).expect(200);
    await post(`/admin/test-employees/${id('e3')}/disable`).expect(409);
    await post(`/admin/test-employees/${id('e3')}/purge`, { confirm: 'no' }).expect(409);
    const out = (await post(`/admin/test-employees/${id('e3')}/purge`, { confirm: 'xoa' }).expect(200)).body;
    expect(out.deleted.attendance_events).toBe(1);
    expect(await fx.db.attendanceEvent.count({ where: { employeeId: id('e3') } })).toBe(0);
    expect(await fx.db.attendanceDay.count({ where: { employeeId: id('e3') } })).toBe(0);
    expect(await fx.db.rosterEntry.count({ where: { employeeId: id('e3') } })).toBe(0);
    expect(await fx.db.attendanceEvent.count({ where: { siteId: id('s2') } })).toBe(before - 1);
    expect(await fx.db.employee.findUnique({ where: { id: id('e3') } })).not.toBeNull();
    await post(`/admin/test-employees/${id('e3')}/disable`).expect(200);
  });

  it('one call purges every test site and test employee together', async () => {
    await seedOps('s3', 'e4');
    await seedOps('s2', 'e5');
    await post(`/admin/test-sites/${id('s3')}/enable`).expect(200);
    await post(`/admin/test-employees/${id('e5')}/enable`).expect(200);
    await post('/admin/test-data/purge', { confirm: 'x' }).expect(409);
    const out = (await post('/admin/test-data/purge', { confirm: 'xoa' }).expect(200)).body;
    expect(out.sites).toBe(1);
    expect(out.employees).toBe(1);
    expect(await fx.db.attendanceEvent.count({ where: { siteId: id('s3') } })).toBe(0);
    expect(await fx.db.attendanceEvent.count({ where: { employeeId: id('e5') } })).toBe(0);
    await post(`/admin/test-sites/${id('s3')}/disable`).expect(200);
    await post(`/admin/test-employees/${id('e5')}/disable`).expect(200);
  });

  it('in test mode only test sites raise alerts', async () => {
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    const mk = (site: string, emp: string) =>
      fx.db.attendanceDay.create({
        data: {
          employeeId: id(emp),
          workDate: day,
          siteId: id(site),
          shiftTemplateId: id('shift'),
          status: 'missing_out',
          lockedAt: new Date(),
          computedAt: new Date(),
        },
      });
    await mk('s2', 'e1');
    await mk('s3', 'e2');
    await post(`/admin/test-sites/${id('s3')}/enable`).expect(200);
    resetTestModeCache();
    expect(await scanMissingCheckout(fx.db, new Date())).toBe(1);
    expect(await fx.db.alert.count({ where: { siteId: id('s3'), kind: 'missing_checkout' } })).toBe(1);
    expect(await fx.db.alert.count({ where: { siteId: id('s2'), kind: 'missing_checkout' } })).toBe(0);
    await post('/admin/test-data/purge', { confirm: 'XOA' }).expect(200);
    await post(`/admin/test-sites/${id('s3')}/disable`).expect(200);
    resetTestModeCache();
    expect(await scanMissingCheckout(fx.db, new Date())).toBe(1); // mode off: the real site alerts again
  });
});
