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

describe.skipIf(!hasDb)('account management (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const tokens = new Map<string, string>();
  const id = (k: string) => fx.ids[k] as string;
  const login = (u: string, p = PASSWORD) =>
    request(app.getHttpServer()).post('/auth/login').send({ username: u, password: p });
  const auth = async (u: string) => {
    if (!tokens.has(u)) tokens.set(u, (await login(u).expect(200)).body.accessToken);
    return { Authorization: `Bearer ${tokens.get(u)}` };
  };
  const call = async (m: 'get' | 'post' | 'patch', u: string, url: string, body?: object) => {
    const agent = request(app.getHttpServer());
    const verb = { get: agent.get, post: agent.post, patch: agent.patch }[m].bind(agent);
    const r = verb(url).set(await auth(u));
    return body ? r.send(body) : r;
  };
  const newOfficer = (username: string, extra: object = {}) =>
    call('post', 'hrhead', '/users', {
      username,
      fullName: `Cán bộ ${username}`,
      roles: [{ roleCode: 'field_officer', orgUnitId: id('cn1') }],
      sites: [{ siteId: id('s1'), fromDate: '2026-12-01' }],
      ...extra,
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

  it('requires the users permission and only lists accounts inside the actor scope', async () => {
    expect((await call('get', 'sc4', '/users')).status).toBe(403);
    expect((await call('get', 'off1', '/users')).status).toBe(403);
    const r = await call('get', 'hrhead', '/users?pageSize=100');
    expect(r.status).toBe(200);
    const names = r.body.items.map((u: { username: string }) => u.username).sort();
    expect(names).toEqual(['hr1', 'hrhead', 'off1']); // admin, lead, acct (công ty) và sc4 (miền Nam) ngoài phạm vi
    expect(r.body.items[0]).not.toHaveProperty('passwordHash');
    expect((await call('get', 'admin', '/users?pageSize=100')).body.total).toBeGreaterThanOrEqual(7);
    expect((await call('get', 'hrhead', `/users/${id('u_sc4')}`)).status).toBe(404);
    expect((await call('get', 'hrhead', '/users?q=off')).body.total).toBe(1);
    const roles = (await call('get', 'hrhead', '/roles')).body;
    expect(roles.find((x: { code: string }) => x.code === 'admin').assignable).toBe(false);
    expect(roles.find((x: { code: string }) => x.code === 'field_officer')).toMatchObject({
      assignable: true,
      siteScoped: true,
    });
  });

  it('creates an account with a one-time temporary password that works for login', async () => {
    const r = await newOfficer('canbo.moi', { phone: '0900000001' });
    expect(r.status).toBe(201);
    expect(r.body.temporaryPassword).toHaveLength(12);
    expect(r.body).toMatchObject({
      username: 'canbo.moi',
      status: 'active',
      roles: [{ roleCode: 'field_officer', orgUnitId: id('cn1') }],
    });
    expect(r.body.sites[0]).toMatchObject({ siteId: id('s1'), fromDate: '2026-12-01', toDate: null });
    expect((await login('canbo.moi', r.body.temporaryPassword)).status).toBe(200);
    expect((await call('get', 'hrhead', `/users/${r.body.id}`)).body).not.toHaveProperty('temporaryPassword');
    expect((await newOfficer('canbo.moi')).status).toBe(409);
    expect((await newOfficer('Bad Name!')).status).toBe(400);
    expect((await newOfficer('x2', { password: 'short' })).status).toBe(400);
    const own = await newOfficer('canbo.pw', { password: 'mat-khau-dai-123' });
    expect(own.body).not.toHaveProperty('temporaryPassword');
    expect((await login('canbo.pw', 'mat-khau-dai-123')).status).toBe(200);
  });

  it('blocks privilege escalation and out-of-scope grants', async () => {
    const bad = (extra: object) => newOfficer('leo.thang', extra).then((r) => r.status);
    expect(await bad({ roles: [{ roleCode: 'hr_head', orgUnitId: id('mb') }], sites: [] })).toBe(403);
    expect(await bad({ roles: [{ roleCode: 'admin', orgUnitId: id('mb') }], sites: [] })).toBe(403);
    expect(await bad({ roles: [{ roleCode: 'field_officer', orgUnitId: id('cn3') }], sites: [] })).toBe(403);
    expect(await bad({ sites: [{ siteId: id('s4'), fromDate: '2026-12-01' }] })).toBe(403);
    expect(await bad({ roles: [] })).toBe(400);
    expect(await bad({ roles: [{ roleCode: 'accountant', orgUnitId: id('cn1') }] })).toBe(400); // giao mục tiêu cho vai trò không gắn mục tiêu
    expect(await bad({ roles: [{ roleCode: 'nope', orgUnitId: id('cn1') }], sites: [] })).toBe(400);
    expect(await fx.db.user.count({ where: { username: 'leo.thang' } })).toBe(0);
    const ok = await call('post', 'admin', '/users', {
      username: 'truong.phong.2',
      fullName: 'TP 2',
      roles: [{ roleCode: 'hr_head', orgUnitId: id('mn') }],
    });
    expect(ok.status).toBe(201);
    // người quản lý cấp thấp hơn không đụng được tài khoản cấp cao/chính mình
    expect((await call('post', 'hrhead', `/users/${id('u_hrhead')}/lock`)).status).toBe(403);
    expect((await call('post', 'hr1', `/users/${id('u_off1')}/lock`)).status).toBe(403); // hr_branch không có users.write
  });

  it('links an employee once and within scope', async () => {
    const a = await newOfficer('lien.ket', { employeeId: id('e1') });
    expect(a.status).toBe(201);
    expect(a.body.employeeId).toBe(id('e1'));
    expect((await newOfficer('lien.ket.2', { employeeId: id('e1') })).status).toBe(409);
    expect((await newOfficer('lien.ket.3', { employeeId: id('e4') })).status).toBe(404); // e4 ngoài phạm vi
  });

  it('updates profile, roles and sites; keeps entries outside the actor scope', async () => {
    const u = (await newOfficer('sua.quyen')).body;
    const r = await call('patch', 'hrhead', `/users/${u.id}`, {
      fullName: 'Tên mới',
      phone: null,
      roles: [{ roleCode: 'site_commander', orgUnitId: id('cn1') }],
      sites: [{ siteId: id('s2'), fromDate: '2026-12-05', toDate: '2026-12-31' }],
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      fullName: 'Tên mới',
      phone: null,
      roles: [{ roleCode: 'site_commander', orgUnitId: id('cn1') }],
    });
    expect(r.body.sites).toEqual([{ siteId: id('s2'), fromDate: '2026-12-05', toDate: '2026-12-31' }]);
    expect(
      (
        await call('patch', 'hrhead', `/users/${u.id}`, {
          roles: [{ roleCode: 'hr_head', orgUnitId: id('cn1') }],
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call('patch', 'hrhead', `/users/${u.id}`, {
          sites: [{ siteId: id('s4'), fromDate: '2026-12-05' }],
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call('patch', 'hrhead', `/users/${u.id}`, {
          sites: [{ siteId: id('s1'), fromDate: '2026-12-05', toDate: '2026-12-01' }],
        })
      ).status,
    ).toBe(400);
    expect((await call('patch', 'hrhead', `/users/${u.id}`, { roles: [] })).status).toBe(400);
    // quyền mới có hiệu lực ngay (cache ngữ cảnh bị xóa): kế toán không có roster.read, cán bộ có
    await call('patch', 'hrhead', `/users/${u.id}`, {
      roles: [{ roleCode: 'accountant', orgUnitId: id('cn1') }],
      sites: [],
    });
    const first = (await login('sua.quyen', u.temporaryPassword).expect(200)).body.accessToken;
    await request(app.getHttpServer())
      .post('/auth/change-password')
      .set({ Authorization: `Bearer ${first}` })
      .send({ oldPassword: u.temporaryPassword, newPassword: 'mat-khau-moi-456' })
      .expect(204);
    const tok = first;
    const roster = () =>
      request(app.getHttpServer())
        .get('/roster?from=2026-12-01&to=2026-12-07')
        .set({ Authorization: `Bearer ${tok}` });
    expect((await roster()).status).toBe(403);
    await call('patch', 'hrhead', `/users/${u.id}`, {
      roles: [{ roleCode: 'field_officer', orgUnitId: id('cn1') }],
      sites: [],
    });
    expect((await roster()).status).not.toBe(403);
    // bảo vệ phần ngoài phạm vi: admin gán thêm vai trò ở miền Nam, hrhead sửa vẫn giữ nguyên
    await call('patch', 'admin', `/users/${u.id}`, {
      roles: [
        { roleCode: 'field_officer', orgUnitId: id('cn1') },
        { roleCode: 'accountant', orgUnitId: id('mn') },
      ],
    });
    await call('patch', 'hrhead', `/users/${u.id}`, {
      fullName: 'Vẫn giữ',
      roles: [{ roleCode: 'field_officer', orgUnitId: id('cn2') }],
    });
    const roles = await fx.db.userRole.findMany({ where: { userId: u.id }, include: { role: true } });
    expect(roles.map((x) => `${x.role.code}@${x.orgUnitId}`).sort()).toEqual(
      [`field_officer@${id('cn2')}`, `accountant@${id('mn')}`].sort(),
    );
  });

  it('accepts a sites-only update when the user already holds a site role, rejects otherwise', async () => {
    const u = (await newOfficer('chi.sua.mt')).body;
    const ok = await call('patch', 'hrhead', `/users/${u.id}`, {
      sites: [{ siteId: id('s2'), fromDate: '2026-12-05' }],
    });
    expect(ok.status).toBe(200);
    expect(ok.body.sites.map((x: { siteId: string }) => x.siteId)).toEqual([id('s2')]);
    const acct = (
      await call('post', 'hrhead', '/users', {
        username: 'ketoan.mt',
        fullName: 'Kế toán',
        roles: [{ roleCode: 'accountant', orgUnitId: id('cn1') }],
      })
    ).body;
    const bad = await call('patch', 'hrhead', `/users/${acct.id}`, {
      sites: [{ siteId: id('s1'), fromDate: '2026-12-05' }],
    });
    expect(bad.status).toBe(400);
  });

  it('locks (ends sessions at once), unlocks, and resets password', async () => {
    const u = (await newOfficer('khoa.mo')).body;
    const tok = (await login('khoa.mo', u.temporaryPassword).expect(200)).body.accessToken;
    const me = () =>
      request(app.getHttpServer())
        .get('/auth/me')
        .set({ Authorization: `Bearer ${tok}` });
    expect((await me()).status).toBe(200);

    const locked = await call('post', 'hrhead', `/users/${u.id}/lock`);
    expect(locked.body.status).toBe('locked');
    expect((await me()).status).toBe(401);
    expect((await login('khoa.mo', u.temporaryPassword)).status).toBe(401);
    expect((await call('post', 'hrhead', `/users/${u.id}/lock`)).status).toBe(409);

    expect((await call('post', 'hrhead', `/users/${u.id}/unlock`)).body.status).toBe('active');
    expect((await call('post', 'hrhead', `/users/${u.id}/unlock`)).status).toBe(409);
    expect((await login('khoa.mo', u.temporaryPassword)).status).toBe(200);

    const tok2 = (await login('khoa.mo', u.temporaryPassword).expect(200)).body.accessToken;
    const reset = await call('post', 'hrhead', `/users/${u.id}/reset-password`, {});
    expect(reset.status).toBe(200);
    expect(reset.body.temporaryPassword).toHaveLength(12);
    expect(
      (
        await request(app.getHttpServer())
          .get('/auth/me')
          .set({ Authorization: `Bearer ${tok2}` })
      ).status,
    ).toBe(401);
    expect((await login('khoa.mo', u.temporaryPassword)).status).toBe(401);
    expect((await login('khoa.mo', reset.body.temporaryPassword)).status).toBe(200);
    expect(
      (await call('post', 'hrhead', `/users/${u.id}/reset-password`, { password: 'dat-tay-12345' })).body
        .temporaryPassword,
    ).toBe('dat-tay-12345');
    expect((await call('post', 'hrhead', `/users/${id('u_hrhead')}/reset-password`, {})).status).toBe(403);
    expect((await call('post', 'hrhead', `/users/${id('u_sc4')}/lock`)).status).toBe(404);
  });

  it('forces a password change after creation or reset until the user changes it', async () => {
    const u = (await newOfficer('doi.mk')).body;
    expect(u.mustChangePassword).toBe(true);
    const l = await login('doi.mk', u.temporaryPassword).expect(200);
    expect(l.body.mustChangePassword).toBe(true);
    const h = { Authorization: `Bearer ${l.body.accessToken}` };
    const api = (url: string) => request(app.getHttpServer()).get(url).set(h);
    const blocked = await api('/roster?from=2026-12-01&to=2026-12-07');
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('password_change_required');
    expect((await api('/alerts')).body.code).toBe('password_change_required');
    const me = await api('/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.mustChangePassword).toBe(true);

    const change = (oldPassword: string, newPassword: string) =>
      request(app.getHttpServer()).post('/auth/change-password').set(h).send({ oldPassword, newPassword });
    expect((await change(u.temporaryPassword, u.temporaryPassword)).status).toBe(400);
    expect((await change('sai-mat-khau', 'mat-khau-moi-123')).status).toBe(401);
    expect((await change(u.temporaryPassword, 'ngan')).status).toBe(400);
    expect((await change(u.temporaryPassword, 'mat-khau-moi-123')).status).toBe(204);

    // cờ được xóa ngay: cùng token dùng được API khác
    expect((await api('/roster?from=2026-12-01&to=2026-12-07')).status).not.toBe(403);
    expect((await api('/auth/me')).body.mustChangePassword).toBe(false);
    expect((await login('doi.mk', 'mat-khau-moi-123')).body.mustChangePassword).toBe(false);

    // đặt lại mật khẩu bật cờ lại; admin gán mật khẩu cũng vậy
    const reset = await call('post', 'hrhead', `/users/${u.id}/reset-password`, {});
    expect((await call('get', 'hrhead', `/users/${u.id}`)).body.mustChangePassword).toBe(true);
    const l2 = await login('doi.mk', reset.body.temporaryPassword).expect(200);
    expect(l2.body.mustChangePassword).toBe(true);
    // refresh vẫn báo cờ
    const rf = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: l2.body.refreshToken });
    expect(rf.body.mustChangePassword).toBe(true);
    // tài khoản mẫu (không qua quản lý tài khoản) không bị ép
    expect((await login('off1')).body.mustChangePassword).toBe(false);
  });

  it('lets only the system admin delete an account, freeing its username and keeping the row', async () => {
    const u = (await newOfficer('xoa.di')).body;
    const session = await login('xoa.di', u.temporaryPassword).expect(200);
    const del = async (who: string, target: string) =>
      request(app.getHttpServer())
        .delete(`/users/${target}`)
        .set(await auth(who));

    expect((await del('hrhead', u.id)).status).toBe(403);
    expect((await del('admin', id('u_admin'))).status).toBe(403);
    expect((await del('admin', u.id)).status).toBe(200);

    expect((await login('xoa.di', u.temporaryPassword)).status).toBe(401);
    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set({ Authorization: `Bearer ${session.body.accessToken}` });
    expect(me.status).toBe(401);
    expect((await call('get', 'admin', `/users/${u.id}`)).status).toBe(404);
    expect((await call('get', 'admin', '/users?q=xoa.di')).body.total).toBe(0);
    expect((await del('admin', u.id)).status).toBe(404);

    const row = await fx.db.user.findUniqueOrThrow({ where: { id: u.id }, include: { roles: true } });
    expect(row).toMatchObject({ status: 'deleted', username: `deleted:${u.id}`, employeeId: null });
    expect(row.roles).toHaveLength(0);
    expect((await newOfficer('xoa.di')).status).toBe(201);
  });

  it('records audit entries without secrets', async () => {
    const logs = await fx.db.auditLog.findMany({ where: { entity: 'user' } });
    const actions = new Set(logs.map((l) => l.action));
    for (const a of ['user.create', 'user.update', 'user.lock', 'user.unlock', 'user.reset_password', 'user.delete'])
      expect(actions.has(a)).toBe(true);
    const text = JSON.stringify(logs, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
    expect(text).not.toMatch(/temporaryPassword|passwordHash|dat-tay-12345|mat-khau-dai/);
  });
});
