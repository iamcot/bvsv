import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import ExcelJS from 'exceljs';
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

describe.skipIf(!hasDb)('admin: scope overview, export, backups (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  let backupDir: string;
  const tokens = new Map<string, string>();
  const id = (k: string) => fx.ids[k] as string;
  const get = async (u: string, url: string, post = false) => {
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
    const agent = request(app.getHttpServer());
    return (post ? agent.post(url) : agent.get(url)).set('Authorization', `Bearer ${tokens.get(u)}`);
  };
  const xlsx = async (u: string, url: string) => {
    await get(u, '/admin/export'); // đăng nhập, lấy token
    const res = await request(app.getHttpServer())
      .get(url)
      .set('Authorization', `Bearer ${tokens.get(u)}`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    const wb = new ExcelJS.Workbook();
    if (res.status === 200) await wb.xlsx.load(res.body as ArrayBuffer);
    return { status: res.status, ws: wb.worksheets[0], type: res.headers['content-type'] as string };
  };

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    backupDir = mkdtempSync(join(tmpdir(), 'bvsv-backups-'));
    process.env.BACKUP_DIR = backupDir;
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
    rmSync(backupDir, { recursive: true, force: true });
    delete process.env.BACKUP_DIR;
  });

  it('scope overview: needs users.read, shows effective scope and why', async () => {
    expect((await get('hr1', '/admin/scope/users')).status).toBe(403);
    const list = await get('admin', '/admin/scope/users?pageSize=50');
    expect(list.status).toBe(200);
    const by = (n: string) => list.body.items.find((x: { username: string }) => x.username === n);
    expect(by('hr1')).toMatchObject({ sites: 3 - 1, units: 1 });
    expect(by('hr1').roles[0]).toMatchObject({ code: 'hr_branch', unit: 'cn1' });
    expect(by('off1').sites).toBe(1);
    expect(by('admin').units).toBeGreaterThanOrEqual(6);

    const d = await get('admin', `/admin/scope/users/${id('u_off1')}`);
    expect(d.status).toBe(200);
    expect(d.body.assignedSites[0]).toMatchObject({ code: 's1' });
    expect(d.body.effective.sites.map((s: { code: string }) => s.code)).toEqual(['s1']);
    expect(d.body.effective.employeeCount).toBeGreaterThanOrEqual(1);

    // hrhead (miền Bắc) không thấy tài khoản miền Nam
    expect((await get('hrhead', `/admin/scope/users/${id('u_sc4')}`)).status).toBe(404);
    const hrList = await get('hrhead', '/admin/scope/users');
    expect(hrList.body.items.map((x: { username: string }) => x.username)).not.toContain('sc4');
  });

  it('who sees a site or unit', async () => {
    const v = await get('admin', `/admin/scope/viewers?siteId=${id('s1')}`);
    expect(v.status).toBe(200);
    const names = v.body.items.map((x: { username: string }) => x.username);
    expect(names).toEqual(expect.arrayContaining(['admin', 'lead', 'hrhead', 'hr1', 'off1']));
    expect(names).not.toContain('sc4');
    const s4 = await get('admin', `/admin/scope/viewers?siteId=${id('s4')}`);
    expect(s4.body.items.map((x: { username: string }) => x.username)).toContain('sc4');
    // tài khoản cấp mục tiêu chỉ thấy mục tiêu được giao, không thấy cả đơn vị
    const u = await get('admin', `/admin/scope/viewers?unitId=${id('cn3')}`);
    const unitViewers = u.body.items.map((x: { username: string }) => x.username);
    expect(unitViewers).toEqual(expect.arrayContaining(['admin', 'lead']));
    expect(unitViewers).not.toContain('sc4');
    expect((await get('admin', '/admin/scope/viewers')).status).toBe(400);
    const pick = await get('admin', '/admin/scope/pick?q=s1');
    expect(pick.body.sites[0].code).toBe('s1');
  });

  it('export: only categories you may read, only inside your scope, never full ID numbers', async () => {
    const kinds = await get('hr1', '/admin/export');
    expect(kinds.body.map((k: { kind: string }) => k.kind)).toEqual(
      expect.arrayContaining(['employees', 'sites', 'customers', 'org-units', 'contracts']),
    );
    expect(kinds.body.map((k: { kind: string }) => k.kind)).not.toContain('users');
    expect((await get('hr1', '/admin/export/users')).status).toBe(403);
    expect((await get('hr1', '/admin/export/nope')).status).toBe(400);

    const emp = await xlsx('hr1', '/admin/export/employees');
    expect(emp.status).toBe(200);
    expect(emp.type).toContain('spreadsheetml');
    const names: string[] = [];
    emp.ws!.eachRow((r, n) => n > 1 && names.push(String(r.getCell(2).value)));
    expect(names).toContain('Nguyễn Văn An');
    expect(names).not.toContain('Phạm Thị Dung'); // chi nhánh khác
    expect(JSON.stringify(emp.ws!.getRow(2).values)).not.toContain('permanent');

    const sites = await xlsx('hr1', '/admin/export/sites');
    const codes: string[] = [];
    sites.ws!.eachRow((r, n) => n > 1 && codes.push(String(r.getCell(1).value)));
    expect(codes.sort()).toEqual(['s1', 's2']);

    const all = await xlsx('admin', '/admin/export/users');
    expect(all.status).toBe(200);
    expect(JSON.stringify(all.ws!.getRow(1).values)).not.toMatch(/mật khẩu|password/i);

    const log = await get('admin', '/audit-logs?action=data.export');
    expect(log.body.items.length).toBeGreaterThanOrEqual(3);
  });

  it('backups: admin only; history, health, verify and run lock', async () => {
    expect((await get('hrhead', '/admin/backups')).status).toBe(403);
    const empty = await get('admin', '/admin/backups');
    expect(empty.body.items).toEqual([]);
    expect(empty.body.status.level).toBe('bad');

    const name = 'bvsv-20261212-020000-scheduled';
    const gz = gzipSync('-- dump\nCREATE TABLE t (a int);\n');
    writeFileSync(join(backupDir, `${name}.sql.gz`), gz);
    const manifest = (sha: string, finished: string) => ({
      name,
      tag: 'scheduled',
      status: 'ok',
      startedAt: finished,
      finishedAt: finished,
      durationSec: 1,
      dbFile: `${name}.sql.gz`,
      dbBytes: gz.length,
      dbSha256: sha,
      filesFile: null,
      filesBytes: null,
      filesSha256: null,
      mirrored: false,
      error: null,
    });
    const good = createHash('sha256').update(gz).digest('hex');
    writeFileSync(
      join(backupDir, `${name}.manifest.json`),
      JSON.stringify(manifest(good, new Date().toISOString())),
    );
    const list = await get('admin', '/admin/backups');
    expect(list.body.items).toHaveLength(1);
    expect(list.body.status.level).toBe('ok');
    expect((await get('admin', `/admin/backups/${name}/verify`, true)).body).toEqual({
      ok: true,
      problems: [],
    });

    writeFileSync(
      join(backupDir, `${name}.manifest.json`),
      JSON.stringify(manifest('0'.repeat(64), new Date().toISOString())),
    );
    const bad = await get('admin', `/admin/backups/${name}/verify`, true);
    expect(bad.body.ok).toBe(false);
    expect(bad.body.problems[0]).toMatch(/mã băm/);
    expect((await get('admin', '/admin/backups/..%2Fetc/verify', true)).status).toBe(404);

    mkdirSync(join(backupDir, '.lock'));
    expect((await get('admin', '/admin/backups/run', true)).status).toBe(409);
    expect(existsSync(join(backupDir, '.lock'))).toBe(true);
  });
});
