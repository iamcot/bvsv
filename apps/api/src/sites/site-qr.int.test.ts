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

describe.skipIf(!hasDb)('site QR token (real DB)', () => {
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
  const get = async (u: string, url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set(await auth(u));
  const post = async (u: string, url: string, body: object = {}) =>
    request(app.getHttpServer())
      .post(url)
      .set(await auth(u))
      .send(body);
  let n = 0;
  const punch = (siteQrToken?: string) =>
    post('off1', '/attendance/events', {
      idempotencyKey: `site-qr-key-${++n}-xxxxxxxx`,
      method: 'manual',
      kind: 'in',
      siteId: id('s1'),
      note: 'kiểm tra mã QR mục tiêu',
      ...(siteQrToken ? { siteQrToken } : {}),
    });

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
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  it('every site has a unique token, shown only through the QR endpoint (and logged)', async () => {
    const all = await fx.db.site.findMany({ select: { qrToken: true } });
    expect(new Set(all.map((s) => s.qrToken)).size).toBe(all.length);
    const r = await get('off1', `/sites/${id('s1')}/qr`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ siteCode: 's1', siteName: 'Mục tiêu s1' });
    expect(r.body.token).toMatch(/^[0-9a-f-]{36,64}$/);
    expect((await get('off1', `/sites/${id('s3')}/qr`)).status).toBe(404);
    expect(
      await fx.db.accessLog.count({ where: { entity: 'site', entityId: id('s1'), field: 'qr_token' } }),
    ).toBe(1);
    // danh sách/chi tiết mục tiêu không lộ mã
    expect(JSON.stringify((await get('off1', '/sites')).body)).not.toContain(r.body.token);
    expect(JSON.stringify((await get('off1', `/sites/${id('s1')}`)).body)).not.toContain(r.body.token);
    // tạo mới cũng sinh mã và không trả ra
    const created = await post('hr1', '/sites', {
      customerId: id('acb'),
      code: 'QR-NEW',
      orgUnitId: id('cn1'),
      name: 'MT mới',
    });
    expect(created.status).toBe(201);
    expect(created.body).not.toHaveProperty('qrToken');
    expect((await get('hr1', `/sites/${created.body.id}/qr`)).body.token).toHaveLength(64);
  });

  it('rotation needs sites.write, invalidates the old token and is audited', async () => {
    const old = (await get('off1', `/sites/${id('s1')}/qr`)).body.token;
    expect((await post('off1', `/sites/${id('s1')}/qr/rotate`)).status).toBe(403);
    expect((await post('hr1', `/sites/${id('s3')}/qr/rotate`)).status).toBe(404);
    const rot = await post('hr1', `/sites/${id('s1')}/qr/rotate`);
    expect(rot.status).toBe(200);
    expect(rot.body.token).not.toBe(old);
    expect((await get('off1', `/sites/${id('s1')}/qr`)).body.token).toBe(rot.body.token);
    expect(await fx.db.auditLog.count({ where: { action: 'site.qr_rotate', entityId: id('s1') } })).toBe(1);
  });

  it('attendance accepts a matching siteQrToken, rejects a wrong one, and still works without it', async () => {
    const token = (await get('off1', `/sites/${id('s1')}/qr`)).body.token as string;
    const wrong = await punch('0'.repeat(64));
    expect(wrong.status).toBe(422);
    expect(wrong.body.code).toBe('wrong_site_qr');
    const other = (await get('hr1', `/sites/${id('s2')}/qr`)).body.token as string;
    expect((await punch(other)).body.code).toBe('wrong_site_qr'); // mã của mục tiêu khác
    // mã đúng và không có mã: đều qua bước kiểm QR (dừng ở lỗi khác vì thiếu nhân viên)
    expect((await punch(token)).body.code).toBe('employee_required');
    expect((await punch()).body.code).toBe('employee_required');
  });
});
