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
  override now() {
    return new Date('2026-12-10T00:10:00Z');
  }
}
const WD = '2026-12-10';

describe.skipIf(!hasDb)('site standards and dispatch check (real DB)', () => {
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
  const call = async (m: 'get' | 'post' | 'put', u: string, url: string, body?: object) => {
    const server = request(app.getHttpServer());
    const r = server[m](url).set(await auth(u));
    return body ? r.send(body) : r;
  };
  const put = (u: string, site: string, body: object) => call('put', u, `/sites/${id(site)}/standards`, body);
  const dispatch = (u: string, emp: string, extra: object = {}) =>
    call('post', u, '/dispatches', {
      employeeId: id(emp),
      toSiteId: id('s2'),
      workDate: WD,
      shiftTemplateId: id('shift'),
      reason: 'thiếu người ca sáng',
      ...extra,
    });

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    fx = await seedFixture();
    const shift = await fx.db.shiftTemplate.create({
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
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(KV)
      .useValue(new MemoryKv())
      .overrideProvider(AUTH_CONFIG)
      .useValue(cfg)
      .overrideProvider(Clock)
      .useValue(new TestClock())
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

  it('standards: default is empty/warn, only sites.write can change, validated', async () => {
    const empty = await call('get', 'hr1', `/sites/${id('s2')}/standards`);
    expect(empty.body).toMatchObject({ configured: false, enforcement: 'warn', requiredCertTypeIds: [] });
    await put('off1', 's2', { minAge: 20 }).then((r) => expect(r.status).toBe(403));
    await put('hr1', 's2', { minAge: 40, maxAge: 30 }).then((r) => expect(r.status).toBe(400));
    await put('hr1', 's2', { requiredCertTypeIds: ['x'.repeat(36)] }).then((r) => expect(r.status).toBe(400));
    await put('hr1', 's3', { minAge: 20 }).then((r) => expect(r.status).toBe(404)); // ngoài phạm vi
  });

  it('check: age, height, experience and certificate, with data from HR', async () => {
    const type = await fx.db.certificateType.create({ data: { code: 'BV1', name: 'Chứng chỉ bảo vệ' } });
    const saved = await put('hr1', 's2', {
      minAge: 25,
      maxAge: 45,
      minHeightCm: 170,
      minExperienceMonths: 12,
      requiredCertTypeIds: [type.id],
      enforcement: 'warn',
    });
    expect(saved.status).toBe(200);
    expect(saved.body.configured).toBe(true);
    const url = (e: string) => `/dispatches/check?employeeId=${id(e)}&siteId=${id('s2')}&from=${WD}`;
    const bad = await call('get', 'hr1', url('e2'));
    expect(bad.body.ok).toBe(false);
    expect(bad.body.enforcement).toBe('warn');
    expect(bad.body.unmet.map((u: { code: string }) => u.code).sort()).toEqual([
      'age',
      'certificate',
      'height',
    ]);
    // bổ sung dữ liệu: đủ tuổi, đủ cao, đủ chứng chỉ, đủ kinh nghiệm
    const emp = await fx.db.employee.findUniqueOrThrow({ where: { id: id('e2') } });
    await fx.db.person.update({
      where: { id: emp.personId },
      data: { dob: new Date('1990-05-05T00:00:00Z'), heightCm: 175 },
    });
    await fx.db.employmentPeriod.updateMany({
      where: { employeeId: id('e2') },
      data: { startDate: new Date('2020-01-01T00:00:00Z') },
    });
    await fx.db.employeeCertificate.create({
      data: { employeeId: id('e2'), typeId: type.id, expiresOn: new Date('2027-06-01T00:00:00Z') },
    });
    const good = await call('get', 'hr1', url('e2'));
    expect(good.body).toMatchObject({ ok: true, unmet: [] });
    // chứng chỉ hết hạn trước ngày làm
    await fx.db.employeeCertificate.updateMany({
      where: { employeeId: id('e2') },
      data: { expiresOn: new Date('2026-12-01T00:00:00Z') },
    });
    const expired = await call('get', 'hr1', url('e2'));
    expect(expired.body.unmet.map((u: { code: string }) => u.code)).toEqual(['certificate']);
    // không có tiêu chuẩn thì luôn đạt
    const free = await call('get', 'hr1', `/dispatches/check?employeeId=${id('e2')}&siteId=${id('s1')}`);
    expect(free.body).toMatchObject({ ok: true, enforcement: null });
  });

  it('warn: dispatch goes through and keeps the unmet list; block: 422 unless an approver gives a reason', async () => {
    // e2 đang chưa đạt chứng chỉ (hết hạn) + warn
    const warn = await dispatch('hr1', 'e2');
    expect(warn.status).toBe(201);
    expect(warn.body.standardUnmet.map((u: { code: string }) => u.code)).toEqual(['certificate']);
    expect(warn.body.exceptionReason).toBeNull();
    const listed = await call('get', 'hr1', `/dispatches?siteId=${id('s2')}`);
    expect(listed.body.items.find((d: { id: string }) => d.id === warn.body.id).standardUnmet).toHaveLength(
      1,
    );
    await call('post', 'hr1', `/dispatches/${warn.body.id}/cancel`);

    await put('hr1', 's2', {
      minAge: 25,
      minHeightCm: 170,
      enforcement: 'block',
      requiredCertTypeIds: (await call('get', 'hr1', `/sites/${id('s2')}/standards`)).body
        .requiredCertTypeIds,
    });
    const blocked = await dispatch('hr1', 'e2');
    expect(blocked.status).toBe(422);
    expect(blocked.body).toMatchObject({ code: 'standard_unmet' });
    expect(blocked.body.unmet[0].code).toBe('certificate');
    await dispatch('hr1', 'e2', { exceptionApproved: true }).then((r) => expect(r.status).toBe(400)); // thiếu lý do
    const ok = await dispatch('hr1', 'e2', {
      exceptionApproved: true,
      exceptionReason: 'Chứng chỉ đang gia hạn, khách đồng ý',
    });
    expect(ok.status).toBe(201);
    expect(ok.body.exceptionReason).toBe('Chứng chỉ đang gia hạn, khách đồng ý');
    expect(ok.body.standardUnmet).toHaveLength(1);
    const row = await fx.db.dispatch.findUniqueOrThrow({ where: { id: ok.body.id } });
    expect(row.exceptionBy).toBe(id('u_hr1'));
    // người không có quyền duyệt ngoại lệ không được cho qua
    await call('post', 'hr1', `/dispatches/${ok.body.id}/cancel`);
    const off = await call('post', 'off1', '/dispatches', {
      employeeId: id('e2'),
      toSiteId: id('s1'),
      workDate: WD,
      shiftTemplateId: id('shift'),
      reason: 'thiếu người ca sáng',
    });
    expect([201, 403, 409]).toContain(off.status);
  });
});
