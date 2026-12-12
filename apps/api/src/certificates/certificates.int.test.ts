import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scanCertificateExpiry } from '@bvsv/core';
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

const ymd = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!hasDb)('certificates and training (real DB)', () => {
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
  const call = async (m: 'post' | 'get' | 'patch' | 'delete', u: string, url: string, body?: object) => {
    const agent = request(app.getHttpServer());
    const req = agent[m](url).set(await auth(u));
    return body ? req.send(body) : req;
  };

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    fx = await seedFixture();
    fx.ids.pccc = (
      await fx.db.certificateType.create({
        data: { code: 'pccc', name: 'PCCC', category: 'fire', validityMonths: 36 },
      })
    ).id;
    fx.ids.ccnv = (
      await fx.db.certificateType.create({
        data: { code: 'ccnv', name: 'CCNV bảo vệ', category: 'security' },
      })
    ).id;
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

  it('creates certificates in scope, suggests expiry from the type validity, rejects bad input', async () => {
    const mk = (extra: object) =>
      call('post', 'hr1', '/certificates', { employeeId: id('e1'), typeId: id('pccc'), ...extra });
    expect(
      (await call('post', 'off1', '/certificates', { employeeId: id('e1'), typeId: id('pccc') })).status,
    ).toBe(403);
    expect(
      (await call('post', 'hr1', '/certificates', { employeeId: id('e3'), typeId: id('pccc') })).status,
    ).toBe(404);
    expect((await mk({ issuedOn: '2026-05-01', expiresOn: '2026-04-01' })).status).toBe(400);
    const r = await mk({ issuedOn: '2026-05-31', number: 'PC-001' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ expiresOn: '2029-05-31', number: 'PC-001', typeCode: 'pccc' });
    const noExpiry = await call('post', 'hr1', '/certificates', { employeeId: id('e1'), typeId: id('ccnv') });
    expect(noExpiry.body.status).toBe('no_expiry');
  });

  it('lists with status filters, scoped to the caller', async () => {
    const soon = await call('post', 'hrhead', '/certificates', {
      employeeId: id('e2'),
      typeId: id('pccc'),
      expiresOn: ymd(20),
    });
    expect(soon.body.status).toBe('expiring_30');
    await call('post', 'hrhead', '/certificates', {
      employeeId: id('e3'),
      typeId: id('pccc'),
      expiresOn: ymd(-5),
    });

    const exp = await call('get', 'hr1', '/certificates?status=expiring');
    expect(exp.body.items.map((c: { employeeId: string }) => c.employeeId)).toEqual([id('e2')]);
    expect((await call('get', 'hr1', '/certificates?status=expired')).body.total).toBe(0); // e3 ở CN2, ngoài phạm vi
    expect((await call('get', 'hrhead', '/certificates?status=expired')).body.total).toBe(1);
    const all = await call('get', 'hr1', '/certificates');
    expect(all.body.items[0].employeeId).toBe(id('e2')); // sắp hết hạn lên đầu
    expect(all.body.items.at(-1).status).toBe('no_expiry'); // không thời hạn xuống cuối

    const sum = await call('get', 'hrhead', '/certificates/summary');
    expect(sum.body.total.expired).toBe(1);
    expect(sum.body.total.expiring_30).toBe(1);
  });

  it('updates and deletes a certificate with audit; out of scope is 404', async () => {
    const c = (await call('get', 'hr1', `/certificates?employeeId=${id('e1')}&typeId=${id('pccc')}`)).body
      .items[0];
    const u = await call('patch', 'hr1', `/certificates/${c.id}`, { expiresOn: '2030-01-01' });
    expect(u.body.expiresOn).toBe('2030-01-01');
    const other = (await call('get', 'hrhead', `/certificates?employeeId=${id('e3')}`)).body.items[0];
    expect((await call('patch', 'hr1', `/certificates/${other.id}`, { note: 'x' })).status).toBe(404);
    expect((await call('delete', 'hr1', `/certificates/${other.id}`)).status).toBe(404);
    expect((await call('delete', 'hr1', `/certificates/${c.id}`)).status).toBe(200);
    expect(await fx.db.auditLog.count({ where: { action: 'certificate.delete' } })).toBe(1);
  });

  it('runs a course: attendees, pass issues a certificate with type validity, fail does not', async () => {
    const course = await call('post', 'hr1', '/training-courses', {
      title: 'Huấn luyện PCCC đợt 1',
      typeId: id('pccc'),
      startsOn: '2026-12-01',
      endsOn: '2026-12-03',
      trainer: 'Cảnh sát PCCC',
    });
    expect(course.status).toBe(201);
    const cid = course.body.id as string;
    expect(
      (await call('post', 'hr1', `/training-courses/${cid}/attendees`, { employeeIds: [id('e3')] })).status,
    ).toBe(404);
    const added = await call('post', 'hr1', `/training-courses/${cid}/attendees`, {
      employeeIds: [id('e1'), id('e2')],
    });
    expect(added.body.attendees).toHaveLength(2);
    // Thêm lại không nhân đôi.
    expect(
      (await call('post', 'hr1', `/training-courses/${cid}/attendees`, { employeeIds: [id('e1')] })).body
        .attendees,
    ).toHaveLength(2);

    const passed = await call('patch', 'hr1', `/training-courses/${cid}/attendees/${id('e1')}`, {
      result: 'passed',
      score: 8.5,
      number: 'PC-123',
    });
    const a1 = passed.body.attendees.find((x: { employeeId: string }) => x.employeeId === id('e1'));
    expect(a1).toMatchObject({ result: 'passed', score: 8.5, certificateExpiresOn: '2029-12-03' });
    const cert = await fx.db.employeeCertificate.findFirstOrThrow({
      where: { employeeId: id('e1'), courseId: cid },
    });
    expect(cert.number).toBe('PC-123');
    // Ghi lại kết quả đạt lần nữa không cấp trùng.
    await call('patch', 'hr1', `/training-courses/${cid}/attendees/${id('e1')}`, { result: 'passed' });
    expect(await fx.db.employeeCertificate.count({ where: { employeeId: id('e1'), courseId: cid } })).toBe(1);

    await call('patch', 'hr1', `/training-courses/${cid}/attendees/${id('e2')}`, { result: 'failed' });
    expect(await fx.db.employeeCertificate.count({ where: { employeeId: id('e2'), courseId: cid } })).toBe(0);
    expect((await call('delete', 'hr1', `/training-courses/${cid}/attendees/${id('e1')}`)).status).toBe(409);

    const list = await call('get', 'hr1', '/training-courses');
    expect(list.body.items[0]).toMatchObject({ attendeeCount: 2, passedCount: 1, typeName: 'PCCC' });
    const done = await call('patch', 'hr1', `/training-courses/${cid}`, { status: 'done' });
    expect(done.body.status).toBe('done');
  });

  it('sends 90/60/30 expiry reminders once per milestone and again after renewal', async () => {
    await fx.db.notification.deleteMany({});
    await fx.db.employeeCertificate.deleteMany({});
    const c = await fx.db.employeeCertificate.create({
      data: { employeeId: id('e1'), typeId: id('pccc'), expiresOn: new Date(`${ymd(80)}T00:00:00Z`) },
    });
    const count = () =>
      fx.db.notification.count({ where: { payload: { path: '$.kind', equals: 'certificate_expiring' } } });
    const now = new Date();
    expect((await scanCertificateExpiry(fx.db, now)).sent).toBe(1);
    expect(await count()).toBeGreaterThan(0);
    const first = await count();
    expect((await scanCertificateExpiry(fx.db, now)).sent).toBe(0);
    expect(await count()).toBe(first);
    // Gần hạn hơn thì sang mốc kế.
    const later = new Date(now.getTime() + 25 * 86_400_000);
    expect((await scanCertificateExpiry(fx.db, later)).sent).toBe(1);
    // Gia hạn (đổi ngày) báo lại.
    await fx.db.employeeCertificate.update({
      where: { id: c.id },
      data: { expiresOn: new Date(`${ymd(85)}T00:00:00Z`) },
    });
    expect((await scanCertificateExpiry(fx.db, now)).sent).toBe(1);
  });
});
