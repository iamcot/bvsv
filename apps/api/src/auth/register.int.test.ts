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
const PW = 'mat-khau-tu-chon-1';

describe.skipIf(!hasDb)('employee self-registration (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const id = (k: string) => fx.ids[k] as string;
  const reg = (b: object) => request(app.getHttpServer()).post('/auth/register').send(b);
  const login = (u: string, p: string) =>
    request(app.getHttpServer()).post('/auth/login').send({ username: u, password: p });
  const admin = async (u: string) => ({
    Authorization: `Bearer ${(await login(u, PASSWORD).expect(200)).body.accessToken}`,
  });

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    process.env.REGISTER_MAX_PER_IP = '1000';
    fx = await seedFixture();
    const phones: Record<string, string> = {
      e1: '0911111111',
      e2: '0922222222',
      e3: '0933333333',
      e4: '0944444444',
    };
    for (const [e, phone] of Object.entries(phones)) {
      const emp = await fx.db.employee.findUniqueOrThrow({ where: { id: id(e) } });
      await fx.db.person.update({ where: { id: emp.personId }, data: { phone } });
    }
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

  it('gives the same answer for every kind of mismatch (no probing)', async () => {
    const bodies = [];
    for (const b of [
      { cccd: '001090000001', phone: '0999999999' }, // sai SĐT
      { cccd: '001090000777', phone: '0911111111' }, // CCCD không có
      { cccd: '001090000005', phone: '0955555555' }, // có CCCD nhưng SĐT không khớp
    ]) {
      const r = await reg({ ...b, password: PW });
      expect(r.status).toBe(400);
      bodies.push(r.body);
    }
    expect(new Set(bodies.map((x) => JSON.stringify(x))).size).toBe(1);
    expect(bodies[0].code).toBe('register_failed');
    expect(JSON.stringify(bodies[0])).not.toMatch(/001090/);
    expect((await reg({ cccd: '12ab', phone: '0911111111', password: PW })).status).toBe(400);
    expect((await reg({ cccd: '001090000001', phone: '0911111111', password: 'ngan' })).status).toBe(400);
    expect(await fx.db.user.count({ where: { username: '0911111111' } })).toBe(0);
  });

  it('creates a role-less account linked to the matched employee, normalising the phone', async () => {
    const r = await reg({ cccd: '001090000001', phone: '+84 911 111 111', password: PW });
    expect(r.status).toBe(201);
    expect(r.body.username).toBe('0911111111');
    expect(r.body).not.toHaveProperty('accessToken');
    const u = await fx.db.user.findUniqueOrThrow({
      where: { username: '0911111111' },
      include: { roles: true, sites: true },
    });
    expect(u).toMatchObject({ employeeId: id('e1'), status: 'active', mustChangePassword: false });
    expect(u.roles).toHaveLength(0);
    const l = await login('0911111111', PW);
    expect(l.status).toBe(200);
    const h = { Authorization: `Bearer ${l.body.accessToken}` };
    const me = await request(app.getHttpServer()).get('/auth/me').set(h);
    expect(me.body.permissions).toEqual([]);
    expect(
      (await request(app.getHttpServer()).get('/roster?from=2026-12-01&to=2026-12-07').set(h)).status,
    ).toBe(403);
    // đăng ký lần hai (nhân viên đã có tài khoản) bị từ chối như mọi lỗi khác
    const again = await reg({ cccd: '001090000001', phone: '0911111111', password: PW });
    expect(again.status).toBe(400);
    expect(again.body.code).toBe('register_failed');
  });

  it('shows pending accounts to the managers in scope, who can then grant roles', async () => {
    await reg({ cccd: '001090000002', phone: '0922222222', password: PW }).expect(201); // e2 @ cn1
    await reg({ cccd: '001090000004', phone: '0944444444', password: PW }).expect(201); // e4 @ cn3
    const pend = async (u: string) =>
      (
        await request(app.getHttpServer())
          .get('/users?noRole=true&pageSize=100')
          .set(await admin(u))
      ).body.items.map((x: { username: string }) => x.username);
    expect((await pend('hrhead')).sort()).toEqual(['0911111111', '0922222222']);
    expect((await pend('admin')).sort()).toEqual(['0911111111', '0922222222', '0944444444']);
    const target = (
      await request(app.getHttpServer())
        .get('/users?q=0922222222')
        .set(await admin('hrhead'))
    ).body.items[0];
    expect(target.roles).toEqual([]);
    expect(target.employeeId).toBe(id('e2'));
    const patch = await request(app.getHttpServer())
      .patch(`/users/${target.id}`)
      .set(await admin('hrhead'))
      .send({
        roles: [{ roleCode: 'field_officer', orgUnitId: id('cn1') }],
        sites: [{ siteId: id('s1'), fromDate: '2026-12-01' }],
      });
    expect(patch.status).toBe(200);
    expect((await pend('hrhead')).sort()).toEqual(['0911111111']);
    const tok = (await login('0922222222', PW).expect(200)).body.accessToken;
    expect(
      (
        await request(app.getHttpServer())
          .get('/roster?from=2026-12-01&to=2026-12-07')
          .set({ Authorization: `Bearer ${tok}` })
      ).status,
    ).not.toBe(403);
    // người quản lý ở miền khác không thấy tài khoản chờ này
    expect(
      (
        await request(app.getHttpServer())
          .get(`/users/${target.id}`)
          .set(await admin('sc4'))
      ).status,
    ).toBe(403);
  });

  it('rate-limits repeated attempts per CCCD and audits without the CCCD', async () => {
    let last = 0;
    for (let i = 0; i < 7; i++)
      last = (await reg({ cccd: '001090000003', phone: '0900000000', password: PW })).status;
    expect(last).toBe(429);
    const logs = await fx.db.auditLog.findMany({ where: { action: { startsWith: 'user.self_register' } } });
    expect(logs.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(logs, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))).not.toMatch(
      /00109000000|mat-khau-tu-chon/,
    );
    expect(logs.some((l) => l.action === 'user.self_register')).toBe(true);
  });
});
