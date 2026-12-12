import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
  t = new Date('2026-12-10T00:10:00Z');
  override now() {
    return this.t;
  }
}
const WD = '2026-12-10';
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);

describe.skipIf(!hasDb)('shift replacements D11 (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const clock = new TestClock();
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
  let entryId = '';
  let repId = '';

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'bvsv-photos-'));
    fx = await seedFixture();
    const { db } = fx;
    const shift = await db.shiftTemplate.create({
      data: {
        code: 'NGAY12',
        name: 'Ngày 12h',
        startTime: '07:00',
        endTime: '19:00',
        crossesMidnight: false,
        paidHours: 12,
        workUnits: 1.5,
        checkinFrom: '06:00',
        checkinTo: '08:00',
        checkoutFrom: '18:30',
        checkoutTo: '20:30',
        lockAfterMin: 120,
      },
    });
    fx.ids.shift = shift.id;
    await db.site.update({ where: { id: id('s1') }, data: { lat: 10.78, lng: 106.7, radiusM: 150 } });
    await db.dispatch.deleteMany({});
    entryId = (
      await db.rosterEntry.create({
        data: {
          employeeId: id('e1'),
          siteId: id('s1'),
          shiftTemplateId: shift.id,
          workDate: new Date(`${WD}T00:00:00Z`),
        },
      })
    ).id;
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(KV)
      .useValue(new MemoryKv())
      .overrideProvider(AUTH_CONFIG)
      .useValue(cfg)
      .overrideProvider(Clock)
      .useValue(clock)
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

  it('manual request: needs permission and scope, one per absent shift', async () => {
    const body = { rosterEntryId: entryId, reason: 'no_show', note: 'Không thấy tới ca' };
    await post('sc4', '/replacements', body).then((r) => expect(r.status).toBe(403));
    const r = await post('hr1', '/replacements', body);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ status: 'open', reason: 'no_show', source: 'manual', workDate: WD });
    expect(r.body.absent.fullName).toBeTruthy();
    expect(r.body.overdue).toBe(true); // hạn = 05:00, giờ hiện tại 07:10
    repId = r.body.id;
    const again = await post('hr1', '/replacements', body);
    expect(again.body.id).toBe(repId);
    const list = await get('hr1', '/replacements');
    expect(list.body.items.map((x: { id: string }) => x.id)).toEqual([repId]);
  });

  it('suggests candidates (not the absent person) with the standard check', async () => {
    const r = await get('hr1', `/replacements/${repId}/candidates`);
    expect(r.status).toBe(200);
    const ids = r.body.items.map((c: { id: string }) => c.id);
    expect(ids).not.toContain(id('e1'));
    expect(r.body.items.every((c: { standardOk: boolean }) => typeof c.standardOk === 'boolean')).toBe(true);
  });

  it('assign creates a dispatch, the replacement punches in, request becomes covered', async () => {
    await post('hr1', `/replacements/${repId}/assign`, { employeeId: id('e1') }).then((r) =>
      expect(r.status).toBe(400),
    );
    const r = await post('hr1', `/replacements/${repId}/assign`, { employeeId: id('e2') });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ status: 'confirmed', dispatchStatus: 'active' });
    expect(r.body.replacement.id).toBe(id('e2'));
    const d = await fx.db.dispatch.findUniqueOrThrow({ where: { id: r.body.dispatchId } });
    expect(d).toMatchObject({ employeeId: id('e2'), toSiteId: id('s1'), replacesEmployeeId: id('e1') });

    const e2 = await fx.db.employee.findUniqueOrThrow({ where: { id: id('e2') } });
    const photo = (
      await request(app.getHttpServer())
        .post('/uploads/attendance-photo')
        .set(await auth('off1'))
        .set('Content-Type', 'image/jpeg')
        .send(JPEG)
    ).body.photoKey;
    const punch = await post('off1', '/attendance/events', {
      idempotencyKey: `repl-key-1-xxxxxxxxxxx`,
      method: 'qr',
      kind: 'in',
      siteId: id('s1'),
      qrToken: e2.qrToken,
      photoKey: photo,
      lat: 10.78,
      lng: 106.7,
    });
    expect(punch.status).toBe(201);

    const open = await get('hr1', '/replacements');
    expect(open.body.items).toHaveLength(0);
    const done = await get('hr1', '/replacements?status=covered');
    expect(done.body.items[0]).toMatchObject({ id: repId, status: 'covered' });
    await post('hr1', `/replacements/${repId}/close`, { status: 'cancelled' }).then((x) =>
      expect(x.status).toBe(409),
    );
  });

  it('can be closed as unfilled with a reason, and reopened by a new manual request', async () => {
    const e = await fx.db.rosterEntry.create({
      data: {
        employeeId: id('e3'),
        siteId: id('s1'),
        shiftTemplateId: id('shift'),
        workDate: new Date(`${WD}T00:00:00Z`),
      },
    });
    const r = await post('hr1', '/replacements', { rosterEntryId: e.id, reason: 'sick' });
    expect(r.status).toBe(201);
    await post('hr1', `/replacements/${r.body.id}/close`, { status: 'unfilled' }).then((x) =>
      expect(x.status).toBe(400),
    );
    const c = await post('hr1', `/replacements/${r.body.id}/close`, {
      status: 'unfilled',
      note: 'Hết người trong bán kính',
    });
    expect(c.body.status).toBe('unfilled');
    const again = await post('hr1', '/replacements', { rosterEntryId: e.id, reason: 'sick' });
    expect(again.body).toMatchObject({ id: r.body.id, status: 'open' });
  });
});
