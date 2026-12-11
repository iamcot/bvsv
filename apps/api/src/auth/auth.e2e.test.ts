import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUDIT_REPO } from '../audit/audit.repo.js';
import { AuditService } from '../audit/audit.service.js';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';
import { KV, MemoryKv } from '../common/kv.js';
import { MemoryAccessRepo, MemoryAuditRepo, PASSWORD } from '../test-support/memory-repos.js';
import { ACCESS_REPO } from './access.repo.js';
import { RequirePermissions } from './auth.decorators.js';
import { AuthModule } from './auth.module.js';
import { signJwt } from './jwt.js';

const cfg: AuthConfig = {
  jwtSecret: 'test-secret-test-secret-test-secret!!',
  accessTtlSec: 900,
  refreshTtlSec: 3600,
  maxFailedLogins: 3,
  lockoutSec: 600,
  secureCookie: false,
};

@Controller('probe')
class ProbeController {
  @Get('open-by-default')
  anyone() {
    return { ok: true };
  }
  @Get('people-write')
  @RequirePermissions('people.write')
  write() {
    return { ok: true };
  }
}

describe('auth + scope (HTTP)', () => {
  let app: INestApplication;
  const access = new MemoryAccessRepo();
  const auditRepo = new MemoryAuditRepo();
  const http = () => request(app.getHttpServer());
  const login = (username: string, password = PASSWORD, client: 'web' | 'mobile' = 'mobile') =>
    http().post('/auth/login').send({ username, password, client });
  const tokenOf = async (u: string) => (await login(u).expect(200)).body.accessToken as string;
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    await access.addUser('lead', { roles: [{ roleCode: 'leadership', orgUnitId: 'co' }], userSites: [] }, [
      'dashboard.read',
    ]);
    await access.addUser('hr1', { roles: [{ roleCode: 'hr_branch', orgUnitId: 'cn1' }], userSites: [] }, [
      'people.read',
      'people.write',
    ]);
    await access.addUser(
      'off1',
      {
        roles: [{ roleCode: 'field_officer', orgUnitId: 'cn1' }],
        userSites: [{ siteId: 's1', fromDate: '2020-01-01', toDate: null }],
      },
      ['people.read'],
    );
    await access.addUser('locked', { roles: [], userSites: [] }, [], 'locked');
    await access.addUser('victim', { roles: [], userSites: [] }, []);
    await access.addUser('pw', { roles: [], userSites: [] }, []);
    const mod = await Test.createTestingModule({ imports: [AuthModule], controllers: [ProbeController] })
      .overrideProvider(ACCESS_REPO)
      .useValue(access)
      .overrideProvider(AUDIT_REPO)
      .useValue(auditRepo)
      .overrideProvider(KV)
      .useValue(new MemoryKv())
      .overrideProvider(AUTH_CONFIG)
      .useValue(cfg)
      .compile();
    app = mod.createNestApplication();
    await app.init();
  });
  afterAll(() => app.close());

  it('denies by default: a route without @Public needs a token', async () => {
    await http().get('/probe/open-by-default').expect(401);
    await http()
      .get('/probe/open-by-default')
      .set(bearer(await tokenOf('off1')))
      .expect(200);
  });

  it('explains an empty or non-JSON login body in Vietnamese instead of a bare validation error', async () => {
    const empty = await http().post('/auth/login').send({}).expect(400);
    expect(empty.body.message).toContain('Thiếu tên đăng nhập');
    expect(empty.body.message).not.toMatch(/^Invalid input/);
    // thân gửi không đúng content-type (không parse thành JSON) cũng ra thông báo rõ
    const text = await http()
      .post('/auth/login')
      .set('Content-Type', 'text/plain')
      .send('{"username":"off1","password":"x"}')
      .expect(400);
    expect(text.body.message).toContain('Dữ liệu không hợp lệ');
    // dữ liệu đúng vẫn đăng nhập được
    await login('off1').expect(200);
  });

  it('rejects wrong password, unknown user and locked account with the same 401 shape', async () => {
    const a = await login('off1', 'sai-mat-khau').expect(401);
    const b = await login('khong-ton-tai', 'abc').expect(401);
    expect(a.body.message).toBe(b.body.message);
    await login('locked').expect(401);
  });

  it('validates the body (400, not 500)', async () => {
    await http().post('/auth/login').send({ username: '' }).expect(400);
  });

  it('temporarily locks after repeated failures, even with the right password', async () => {
    for (let i = 0; i < 3; i++) await login('victim', 'sai').expect(401);
    const res = await login('victim').expect(429);
    expect(res.body.retryAfterSec).toBeGreaterThan(0);
    expect(access.failures.get('victim')).toBe(3);
  });

  it('rejects tampered, foreign-secret and expired tokens', async () => {
    const t = await tokenOf('off1');
    const [h, p, s] = t.split('.') as [string, string, string];
    const forged = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url').toString()), sub: 'lead' }),
    ).toString('base64url');
    await http()
      .get('/auth/me')
      .set(bearer(`${h}.${forged}.${s}`))
      .expect(401);
    const now = Math.floor(Date.now() / 1000);
    const foreign = signJwt(
      { sub: 'lead', sid: 'x', iat: now, exp: now + 60 },
      'another-secret-another-secret-123',
    );
    await http().get('/auth/me').set(bearer(foreign)).expect(401);
    const expired = signJwt({ sub: 'lead', sid: 'x', iat: now - 100, exp: now - 10 }, cfg.jwtSecret);
    await http().get('/auth/me').set(bearer(expired)).expect(401);
    await http().get('/auth/me').expect(401);
  });

  it('each user sees only their own scope', async () => {
    const me = async (u: string) =>
      (
        await http()
          .get('/auth/me')
          .set(bearer(await tokenOf(u)))
          .expect(200)
      ).body;
    expect((await me('lead')).scope.siteIds.sort()).toEqual(['s1', 's2', 's3', 's4']);
    expect((await me('hr1')).scope.siteIds.sort()).toEqual(['s1', 's2']);
    const off = await me('off1');
    expect(off.scope.siteIds).toEqual(['s1']);
    expect(off.scope.unitIds).toEqual([]);
  });

  it('enforces permissions per route', async () => {
    await http()
      .get('/probe/people-write')
      .set(bearer(await tokenOf('off1')))
      .expect(403);
    await http()
      .get('/probe/people-write')
      .set(bearer(await tokenOf('hr1')))
      .expect(200);
  });

  it('rotates refresh tokens and refuses reuse', async () => {
    const first = (await login('off1').expect(200)).body;
    const second = (await http().post('/auth/refresh').send({ refreshToken: first.refreshToken }).expect(200))
      .body;
    expect(second.refreshToken).not.toBe(first.refreshToken);
    await http().post('/auth/refresh').send({ refreshToken: first.refreshToken }).expect(401);
    await http().get('/auth/me').set(bearer(second.accessToken)).expect(200);
    // access token của phiên đã xoay không còn dùng được
    await http().get('/auth/me').set(bearer(first.accessToken)).expect(401);
  });

  it('web client keeps the refresh token in an httpOnly cookie only', async () => {
    const res = await login('off1', PASSWORD, 'web').expect(200);
    expect(res.body.refreshToken).toBeUndefined();
    const cookie = (res.headers['set-cookie'] as unknown as string[])[0] as string;
    expect(cookie).toMatch(/bvsv_rt=.+HttpOnly.+SameSite=Lax/);
    const rt = cookie.split(';')[0] as string;
    const refreshed = await http().post('/auth/refresh').set('Cookie', rt).send({}).expect(200);
    expect(refreshed.body.refreshToken).toBeUndefined();
    expect(refreshed.body.accessToken).toBeTruthy();
  });

  it('logout revokes the access token immediately', async () => {
    const t = await tokenOf('off1');
    await http().post('/auth/logout').set(bearer(t)).expect(204);
    await http().get('/auth/me').set(bearer(t)).expect(401);
  });

  it('change-password checks the old one and signs out other sessions', async () => {
    const a = (await login('pw').expect(200)).body;
    const b = (await login('pw').expect(200)).body;
    await http()
      .post('/auth/change-password')
      .set(bearer(a.accessToken))
      .send({ oldPassword: 'sai', newPassword: 'mat-khau-moi-123' })
      .expect(401);
    await http()
      .post('/auth/change-password')
      .set(bearer(a.accessToken))
      .send({ oldPassword: PASSWORD, newPassword: 'short' })
      .expect(400);
    await http()
      .post('/auth/change-password')
      .set(bearer(a.accessToken))
      .send({ oldPassword: PASSWORD, newPassword: 'mat-khau-moi-123' })
      .expect(204);
    await http().get('/auth/me').set(bearer(b.accessToken)).expect(401);
    await http().get('/auth/me').set(bearer(a.accessToken)).expect(200);
    await login('pw').expect(401);
    await login('pw', 'mat-khau-moi-123').expect(200);
  });

  it('writes a verifiable audit chain for logins, and detects tampering', async () => {
    const audit = app.get(AuditService);
    expect(auditRepo.rows.some((r) => r.action === 'auth.login')).toBe(true);
    expect(auditRepo.rows.some((r) => r.action === 'auth.login_failed')).toBe(true);
    expect(await audit.verify()).toBeNull();
    const target = auditRepo.rows[2];
    if (!target) throw new Error('expected audit rows');
    target.action = 'auth.nothing';
    expect(await audit.verify()).toBe(target.id);
  });
});
