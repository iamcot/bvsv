import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { remindUnconfirmedHandovers } from '@bvsv/core';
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

describe.skipIf(!hasDb)('shift handovers (real DB)', () => {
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
  const post = async (u: string, url: string, body: object = {}) =>
    request(app.getHttpServer())
      .post(url)
      .set(await auth(u))
      .send(body);
  const get = async (u: string, url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set(await auth(u));
  const body = (extra: object = {}) => ({
    siteId: id('s1'),
    workDate: '2026-12-10',
    fromShiftTemplateId: id('day'),
    toShiftTemplateId: id('night'),
    headcountOut: 3,
    headcountIn: 3,
    equipmentNote: 'Đủ 3 bộ đàm, 2 gậy',
    incidentNote: 'Không',
    summary: 'Bàn giao bình thường',
    ...extra,
  });

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    fx = await seedFixture();
    const mk = (code: string, start: string, end: string, cross: boolean) =>
      fx.db.shiftTemplate.create({
        data: {
          code,
          name: code,
          startTime: start,
          endTime: end,
          crossesMidnight: cross,
          paidHours: 12,
          workUnits: 1.5,
          checkinFrom: '06:00',
          checkinTo: '08:00',
          checkoutFrom: '18:30',
          checkoutTo: '20:30',
          lockAfterMin: 120,
        },
      });
    fx.ids.day = (await mk('NGAY', '07:00', '19:00', false)).id;
    fx.ids.night = (await mk('DEM', '19:00', '07:00', true)).id;
    fx.ids.post = (await fx.db.post.create({ data: { siteId: id('s1'), name: 'Cổng chính' } })).id;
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

  it('creates a handover in scope, validates input, audits', async () => {
    expect((await post('hr1', '/handovers', body())).status).toBe(403); // hành chính chi nhánh không có attendance.write
    expect((await post('off1', '/handovers', body({ siteId: id('s3') }))).status).toBe(404);
    expect((await post('off1', '/handovers', body({ toShiftTemplateId: id('day') }))).status).toBe(400);
    expect((await post('off1', '/handovers', body({ headcountOut: -1 }))).status).toBe(400);
    expect((await post('off1', '/handovers', body({ postId: id('s2') }))).status).toBe(404);
    const r = await post('off1', '/handovers', body({ postId: id('post') }));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      status: 'draft',
      siteName: 'Mục tiêu s1',
      postName: 'Cổng chính',
      fromShiftName: 'NGAY',
      toShiftName: 'DEM',
      headcountOut: 3,
      workDate: '2026-12-10',
    });
    expect(typeof r.body.createdByName).toBe('string');
    expect(r.body.confirmedBy).toBeNull();
    expect(await fx.db.auditLog.count({ where: { action: 'handover.create', entityId: r.body.id } })).toBe(1);
  });

  it('lists scoped handovers with filters', async () => {
    await post('off1', '/handovers', body({ workDate: '2026-12-11' })).then((r) =>
      expect(r.status).toBe(201),
    );
    const all = await get('hr1', '/handovers');
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(2);
    expect((await get('hr1', '/handovers?from=2026-12-11&to=2026-12-11')).body.total).toBe(1);
    expect((await get('hr1', `/handovers?siteId=${id('s1')}&status=confirmed`)).body.total).toBe(0);
    expect((await get('hr1', `/handovers?siteId=${id('s3')}`)).status).toBe(404);
    expect((await get('sc4', '/handovers')).body.total).toBe(0); // chỉ huy mục tiêu khác chỉ thấy phạm vi mình
    const one = all.body.items[0];
    expect((await get('hr1', `/handovers/${one.id}`)).status).toBe(200);
    expect((await get('sc4', `/handovers/${one.id}`)).status).toBe(404);
  });

  it('is confirmed once by someone other than the author', async () => {
    const h = (await get('hr1', '/handovers?status=draft')).body.items[0];
    expect((await post('off1', `/handovers/${h.id}/confirm`)).status).toBe(403); // người lập
    expect((await post('sc4', `/handovers/${h.id}/confirm`)).status).toBe(404); // ngoài phạm vi
    const ok = await post('hr1', `/handovers/${h.id}/confirm`);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ status: 'confirmed', confirmedBy: id('u_hr1') });
    expect(ok.body.confirmedAt).not.toBeNull();
    expect((await post('hr1', `/handovers/${h.id}/confirm`)).status).toBe(409);
    expect(await fx.db.auditLog.count({ where: { action: 'handover.confirm', entityId: h.id } })).toBe(1);
  });

  it('reminds the site officer once when a handover stays unconfirmed for 30 minutes', async () => {
    const draft = await fx.db.shiftHandover.findFirstOrThrow({ where: { status: 'draft' } });
    const base = new Date(draft.createdAt.getTime());
    expect(await remindUnconfirmedHandovers(fx.db, new Date(base.getTime() + 10 * 60_000))).toBe(0);
    const before = await fx.db.notification.count({ where: { userId: id('u_off1') } });
    expect(await remindUnconfirmedHandovers(fx.db, new Date(base.getTime() + 31 * 60_000))).toBe(1);
    expect(await fx.db.notification.count({ where: { userId: id('u_off1') } })).toBe(before + 1);
    expect(await remindUnconfirmedHandovers(fx.db, new Date(base.getTime() + 60 * 60_000))).toBe(0);
  });
});
