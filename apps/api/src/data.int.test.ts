import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { workDateOf } from '@bvsv/shared';
import { AuditService } from './audit/audit.service.js';
import { AUTH_CONFIG, type AuthConfig } from './common/config.js';
import { KV, MemoryKv } from './common/kv.js';
import { AppModule } from './app.module.js';
import { closePrisma, getPrisma } from './prisma/prisma.js';
import { hasDb, PASSWORD, seedFixture, type Fixture } from './test-support/db-fixture.js';

// Test tích hợp trên DB thật (MySQL/MariaDB tên *_test). Bỏ qua khi không có DATABASE_URL.
const cfg: AuthConfig = {
  jwtSecret: 'test-secret-test-secret-test-secret!!',
  accessTtlSec: 900,
  refreshTtlSec: 3600,
  maxFailedLogins: 50,
  lockoutSec: 60,
  secureCookie: false,
};

describe.skipIf(!hasDb)('scoped data API (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const tokens = new Map<string, string>();
  const http = () => request(app.getHttpServer());
  const as = async (user: string) => {
    if (!tokens.has(user)) {
      const r = await http().post('/auth/login').send({ username: user, password: PASSWORD }).expect(200);
      tokens.set(user, r.body.accessToken);
    }
    return { Authorization: `Bearer ${tokens.get(user)}` };
  };
  const get = async (user: string, url: string) =>
    http()
      .get(url)
      .set(await as(user));
  const send = async (user: string, method: 'post' | 'patch' | 'delete', url: string, body?: object) => {
    const agent = request(app.getHttpServer());
    const call = agent[method].bind(agent);
    return call(url)
      .set(await as(user))
      .send(body);
  };
  const id = (k: string) => fx.ids[k] as string;
  const names = (r: { body: { items: { fullName?: string; name?: string; code?: string }[] } }) =>
    r.body.items.map((i) => i.fullName ?? i.name ?? i.code).sort();
  const day = (offset: number) => workDateOf(new Date(Date.now() + offset * 86400_000));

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
    await app.init();
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  describe('org tree', () => {
    it('shows ancestors for context but marks only managed units inScope', async () => {
      const t = (await get('hr1', '/org-units').then((r) => r.body)) as {
        code: string;
        inScope: boolean;
        parentId: string | null;
      }[];
      expect(t.map((u) => u.code).sort()).toEqual(['cn1', 'co', 'mb']);
      expect(t.filter((u) => u.inScope).map((u) => u.code)).toEqual(['cn1']);
    });
    it('site-level officer sees only the path to their site', async () => {
      const t = (await get('off1', '/org-units').then((r) => r.body)) as { code: string; inScope: boolean }[];
      expect(t.map((u) => u.code).sort()).toEqual(['cn1', 'co', 'mb']);
      expect(t.some((u) => u.inScope)).toBe(false);
    });
    it('lets hr_head add a branch under their region only', async () => {
      const ok = await send('hrhead', 'post', '/org-units', {
        parentId: id('mb'),
        kind: 'branch',
        code: 'cn9',
        name: 'Chi nhánh 9',
      });
      expect(ok.status).toBe(201);
      await send('hrhead', 'post', '/org-units', {
        parentId: id('mn'),
        kind: 'branch',
        code: 'cn8',
        name: 'x',
      }).then((r) => expect(r.status).toBe(403));
      await send('hrhead', 'post', '/org-units', {
        parentId: id('co'),
        kind: 'branch',
        code: 'cn7',
        name: 'x',
      }).then((r) => expect(r.status).toBe(403));
      await send('hrhead', 'post', '/org-units', {
        parentId: id('mb'),
        kind: 'region',
        code: 'r',
        name: 'x',
      }).then((r) => expect(r.status).toBe(400));
      await send('hr1', 'post', '/org-units', {
        parentId: id('cn1'),
        kind: 'branch',
        code: 'z',
        name: 'x',
      }).then((r) => expect(r.status).toBe(403));
    });
    it('rejects cycles and moves outside scope', async () => {
      await send('admin', 'patch', `/org-units/${id('mb')}`, { parentId: id('cn1') }).then((r) =>
        expect(r.status).toBe(400),
      );
      await send('hr1', 'patch', `/org-units/${id('cn1')}`, { name: 'hack' }).then((r) =>
        expect(r.status).toBe(403),
      ); // thiếu org.write
      await send('hrhead', 'patch', `/org-units/${id('cn3')}`, { name: 'hack' }).then((r) =>
        expect(r.status).toBe(404),
      ); // ngoài phạm vi
    });
  });

  describe('customers and sites', () => {
    it('each user lists only sites in scope', async () => {
      expect(names(await get('lead', '/sites'))).toEqual([
        'Mục tiêu s1',
        'Mục tiêu s2',
        'Mục tiêu s3',
        'Mục tiêu s4',
      ]);
      expect(names(await get('hrhead', '/sites'))).toEqual(['Mục tiêu s1', 'Mục tiêu s2', 'Mục tiêu s3']);
      expect(names(await get('hr1', '/sites'))).toEqual(['Mục tiêu s1', 'Mục tiêu s2']);
      expect(names(await get('off1', '/sites'))).toEqual(['Mục tiêu s1']);
      expect(names(await get('sc4', '/sites'))).toEqual(['Mục tiêu s4']);
    });
    it('hides out-of-scope sites behind 404, not 403', async () => {
      await get('hr1', `/sites/${id('s3')}`).then((r) => expect(r.status).toBe(404));
      await get('hr1', `/sites/${id('s1')}`).then((r) => expect(r.status).toBe(200));
      await get('hr1', `/sites/${id('s3')}/posts`).then((r) => expect(r.status).toBe(404));
    });
    it('filters narrow but never widen scope', async () => {
      expect(names(await get('hr1', `/sites?customerId=${id('vcb')}`))).toEqual([]);
      expect(names(await get('hr1', `/sites?groupName=${encodeURIComponent('Chi nhánh Q1')}`))).toEqual([
        'Mục tiêu s1',
      ]);
      expect(names(await get('hr1', '/sites?q=s2'))).toEqual(['Mục tiêu s2']);
    });
    it('work unit (?workUnit=) narrows lists for office users, never widens, ignored for field users', async () => {
      expect(names(await get('lead', `/sites?workUnit=${id('cn1')}`))).toEqual([
        'Mục tiêu s1',
        'Mục tiêu s2',
      ]);
      expect(names(await get('lead', `/sites?workUnit=${id('mb')}`))).toEqual([
        'Mục tiêu s1',
        'Mục tiêu s2',
        'Mục tiêu s3',
      ]);
      expect(names(await get('hr1', `/sites?workUnit=${id('cn3')}`))).toEqual([]);
      expect(names(await get('off1', `/sites?workUnit=${id('cn3')}`))).toEqual(['Mục tiêu s1']);
      expect(names(await get('lead', `/customers/list?workUnit=${id('cn3')}`))).toEqual(['Vietcombank']);
      expect((await get('hr1', '/auth/me')).body.homeUnitId).toBe(id('cn1'));
      expect((await get('hrhead', '/auth/me')).body.homeUnitId).toBe(id('mb'));
      expect((await get('lead', '/auth/me')).body.homeUnitId).toBeNull();
    });
    it('customers appear only through in-scope sites, with scoped counts', async () => {
      const hr = await get('hr1', '/customers/list');
      expect(hr.body.items.map((c: { code: string; siteCount: number }) => [c.code, c.siteCount])).toEqual([
        ['ACB', 2],
      ]);
      expect(names(await get('sc4', '/customers/list'))).toEqual(['Vietcombank']);
      const groups = await get('hrhead', `/customers/${id('acb')}/groups`);
      expect(groups.body).toHaveLength(2);
      await get('sc4', `/customers/${id('acb')}/groups`).then((r) => expect(r.status).toBe(404));
    });
    it('creates a customer, then a site; new site shows up at once for the manager', async () => {
      const c = await send('hr1', 'post', '/customers', { code: 'NEWC', name: 'Khách mới' });
      expect(c.status).toBe(201);
      await send('hr1', 'post', '/customers', { code: 'NEWC', name: 'trùng' }).then((r) =>
        expect(r.status).toBe(409),
      );
      expect(names(await get('hr1', '/customers/list'))).toContain('Khách mới');
      await send('hr1', 'post', '/sites', {
        customerId: c.body.id,
        orgUnitId: id('cn2'),
        code: 'x1',
        name: 'x',
      }).then((r) => expect(r.status).toBe(403));
      const s = await send('hr1', 'post', '/sites', {
        customerId: c.body.id,
        orgUnitId: id('cn1'),
        code: 'x2',
        name: 'Mục tiêu mới',
        groupName: 'Nhóm A',
      });
      expect(s.status).toBe(201);
      expect(names(await get('hr1', '/sites'))).toContain('Mục tiêu mới');
      await send('off1', 'post', '/sites', {
        customerId: c.body.id,
        orgUnitId: id('cn1'),
        code: 'x3',
        name: 'x',
      }).then((r) => expect(r.status).toBe(403));
      // khách mới tạo của hr1 không lộ cho người khác
      expect(names(await get('sc4', '/customers/list'))).not.toContain('Khách mới');
    });
    it('lets managers edit customer and site codes, rejecting duplicates and bad characters', async () => {
      await send('hr1', 'patch', `/sites/${id('s1')}`, { code: 'DN-ATM-01' }).then((r) => {
        expect(r.status).toBe(200);
        expect(r.body.code).toBe('DN-ATM-01');
      });
      await send('hr1', 'patch', `/sites/${id('s2')}`, { code: 'dn-atm-01' }).then((r) =>
        expect(r.status).toBe(409),
      );
      await send('hr1', 'patch', `/sites/${id('s2')}`, { code: 'có dấu' }).then((r) =>
        expect(r.status).toBe(400),
      );
      await send('hr1', 'patch', `/sites/${id('s1')}`, { code: 's1' }).then((r) =>
        expect(r.status).toBe(200),
      );
      await send('hr1', 'patch', `/customers/${id('acb')}`, { code: 'ACB-HCM' }).then((r) =>
        expect(r.status).toBe(200),
      );
      await send('hr1', 'patch', `/customers/${id('acb')}`, { code: 'VCB' }).then((r) =>
        expect(r.status).toBe(409),
      );
      await send('hr1', 'patch', `/customers/${id('acb')}`, { code: 'ACB' }).then((r) =>
        expect(r.status).toBe(200),
      );
    });
    it('only admin edits staffing (requirements and planned headcount)', async () => {
      await send('hr1', 'patch', `/sites/${id('s1')}`, { plannedGuards: 9 }).then((r) =>
        expect(r.status).toBe(403),
      );
      await send('hr1', 'patch', `/requirements/${id('s1')}`, { headcount: 2 }).then((r) =>
        expect(r.status).toBe(403),
      );
      await send('hr1', 'delete', `/requirements/${id('s1')}`).then((r) => expect(r.status).toBe(403));
      await get('hr1', `/sites/${id('s1')}/requirements`).then((r) => expect(r.status).toBe(200));
      await send('admin', 'patch', `/sites/${id('s1')}`, { plannedGuards: 9 }).then((r) =>
        expect(r.status).toBe(200),
      );
      // giá trị không đổi thì người khác vẫn lưu được form mục tiêu
      await send('hr1', 'patch', `/sites/${id('s1')}`, { plannedGuards: 9, name: 'Mục tiêu s1' }).then((r) =>
        expect(r.status).toBe(200),
      );
    });
    it('manages posts of an in-scope site only', async () => {
      const p = await send('hr1', 'post', `/sites/${id('s1')}/posts`, { name: 'Cổng chính' });
      expect(p.status).toBe(201);
      await send('hr1', 'patch', `/posts/${p.body.id}`, { name: 'Cổng 1' }).then((r) =>
        expect(r.status).toBe(200),
      );
      await send('hr1', 'post', `/sites/${id('s3')}/posts`, { name: 'x' }).then((r) =>
        expect(r.status).toBe(404),
      );
      await send('sc4', 'patch', `/posts/${p.body.id}`, { name: 'x' }).then((r) =>
        expect(r.status).toBe(403),
      );
    });
  });

  describe('employees', () => {
    it('shows the customer branch of the current site, not the legacy group name', async () => {
      const db = getPrisma();
      const b = await db.customerBranch.create({
        data: { customerId: id('acb'), code: 'PGD1', name: 'PGD Mỹ Tho' },
      });
      const siteOf = async () =>
        (await get('hr1', '/people?q=An')).body.items.find(
          (e: { name: string }) => e.name === 'Nguyễn Văn An',
        ).site as { group: string | null };
      expect((await siteOf()).group).toBeNull();
      await db.site.update({ where: { id: id('s1') }, data: { customerBranchId: b.id } });
      expect((await siteOf()).group).toBe('PGD Mỹ Tho');
      await db.site.update({ where: { id: id('s1') }, data: { customerBranchId: null } });
      await db.customerBranch.delete({ where: { id: b.id } });
    });

    it('lists by scope: unit membership, site assignment and active dispatch', async () => {
      expect(names(await get('hr1', '/employees'))).toEqual([
        'Hoàng Văn Em',
        'Nguyễn Văn An',
        'Trần Thị Bình',
      ]);
      // cán bộ cấp mục tiêu: chỉ người biên chế/điều động tới s1, không thấy người chỉ cùng chi nhánh
      expect(names(await get('off1', '/employees'))).toEqual(['Hoàng Văn Em', 'Nguyễn Văn An']);
      expect(names(await get('sc4', '/employees'))).toEqual(['Phạm Thị Dung']);
      expect(names(await get('lead', '/employees'))).toHaveLength(5);
    });
    it('search is accent-insensitive and cannot reach outside scope', async () => {
      expect(names(await get('hr1', '/employees?q=nguyen'))).toEqual(['Nguyễn Văn An']);
      expect(names(await get('hr1', '/employees?q=Cuong'))).toEqual([]);
      expect(names(await get('hr1', `/employees?siteId=${id('s3')}`))).toEqual([]);
      expect(names(await get('hrhead', `/employees?orgUnitId=${id('cn2')}`))).toEqual(['Lê Văn Cường']);
    });
    it('masks the CCCD-based code unless the role may read sensitive data', async () => {
      const masked = (await get('hrhead', `/employees/${id('e1')}`)).body;
      expect(masked.code).toBe('••••••••0001');
      expect(masked.cccdMasked).toBe('••••••••0001');
      const open = (await get('hr1', `/employees/${id('e1')}`)).body;
      expect(open.code).toBe('001090000001');
      expect(open.cccd).toBeUndefined();
    });
    it('reveals the full CCCD only with permission and writes an access log', async () => {
      await get('hrhead', `/employees/${id('e1')}?reveal=cccd`).then((r) => expect(r.status).toBe(403));
      const r = await get('hr1', `/employees/${id('e1')}?reveal=cccd`);
      expect(r.body.cccd).toBe('001090000001');
      const logs = await fx.db.accessLog.findMany({ where: { userId: id('u_hr1'), field: 'cccd' } });
      expect(logs).toHaveLength(1);
      expect(logs[0]?.entityId).toBe(id('e1'));
    });
    it('returns 404 for an employee outside scope', async () => {
      await get('hr1', `/employees/${id('e3')}`).then((r) => expect(r.status).toBe(404));
      await get('off1', `/employees/${id('e2')}`).then((r) => expect(r.status).toBe(404));
      await send('hr1', 'patch', `/employees/${id('e3')}`, { title: 'x' }).then((r) =>
        expect(r.status).toBe(404),
      );
    });
    it('creates an employee with encrypted CCCD, blocks duplicates and foreign branches', async () => {
      const body = {
        fullName: 'Vũ Văn Giang',
        cccd: '001090000099',
        orgUnitId: id('cn1'),
        startDate: day(0),
      };
      const r = await send('hr1', 'post', '/employees', body);
      expect(r.status).toBe(201);
      expect(r.body.fullName).toBe('Vũ Văn Giang');
      const p = await fx.db.person.findFirstOrThrow({ where: { fullName: 'Vũ Văn Giang' } });
      expect(p.cccdEnc).not.toContain('001090000099');
      await send('hr1', 'post', '/employees', body).then((x) => expect(x.status).toBe(409));
      await send('hr1', 'post', '/employees', { ...body, cccd: '001090000098', orgUnitId: id('cn2') }).then(
        (x) => expect(x.status).toBe(403),
      );
      await send('hr1', 'post', '/employees', { ...body, cccd: 'abc' }).then((x) =>
        expect(x.status).toBe(400),
      );
      await send('off1', 'post', '/employees', { ...body, cccd: '001090000097' }).then((x) =>
        expect(x.status).toBe(403),
      );
    });
    it('assigns to in-scope sites, refuses overlap, and ends assignments', async () => {
      const a = await send('hr1', 'post', `/employees/${id('e2')}/assignments`, {
        siteId: id('s2'),
        fromDate: day(0),
      });
      expect(a.status).toBe(201);
      await send('hr1', 'post', `/employees/${id('e2')}/assignments`, {
        siteId: id('s1'),
        fromDate: day(1),
      }).then((r) => expect(r.status).toBe(409));
      await send('hr1', 'post', `/employees/${id('e1')}/assignments`, {
        siteId: id('s3'),
        fromDate: day(30),
      }).then((r) => expect(r.status).toBe(404));
      await send('hr1', 'patch', `/assignments/${a.body.id}`, { toDate: day(0) }).then((r) =>
        expect(r.status).toBe(200),
      );
      await send('hr1', 'post', `/employees/${id('e2')}/assignments`, {
        siteId: id('s1'),
        fromDate: day(1),
      }).then((r) => expect(r.status).toBe(201));
    });
    it('on resignation rotates the QR token and closes assignment and period', async () => {
      const before = await fx.db.employee.findUniqueOrThrow({ where: { id: id('e1') } });
      await send('hr1', 'patch', `/employees/${id('e1')}`, { status: 'abandoned' }).then((r) =>
        expect(r.status).toBe(200),
      );
      const after = await fx.db.employee.findUniqueOrThrow({
        where: { id: id('e1') },
        include: { assignments: true, periods: true },
      });
      expect(after.qrToken).not.toBe(before.qrToken);
      expect(after.assignments.every((x) => x.toDate !== null)).toBe(true);
      expect(after.periods[0]?.endReason).toBe('abandoned');
    });
  });

  describe('shift templates and roster', () => {
    const shift = {
      code: 'DEM12',
      name: 'Đêm 12h',
      startTime: '18:00',
      endTime: '06:00',
      paidHours: 12,
      workUnits: 1.5,
      checkinFrom: '17:00',
      checkinTo: '19:00',
      checkoutFrom: '05:30',
      checkoutTo: '07:30',
    };
    let shiftId = '';
    it('only hr_head writes shift templates; everyone with shifts.read reads', async () => {
      await send('hr1', 'post', '/shift-templates', shift).then((r) => expect(r.status).toBe(403));
      const r = await send('hrhead', 'post', '/shift-templates', shift);
      expect(r.status).toBe(201);
      expect(r.body.crossesMidnight).toBe(true);
      expect(r.body.kind).toBe('special'); // chưa chọn loại hình ca
      shiftId = r.body.id;
      const typed = await send('hrhead', 'patch', `/shift-templates/${shiftId}`, { kind: 'night12' });
      expect(typed.body.kind).toBe('night12');
      await send('hrhead', 'patch', `/shift-templates/${shiftId}`, { kind: 'khac' }).then((x) =>
        expect(x.status).toBe(400),
      );
      const withKind = await send('hrhead', 'post', '/shift-templates', {
        ...shift,
        code: 'DEM12B',
        kind: 'shift8',
      });
      expect(withKind.body.kind).toBe('shift8');
      await send('hrhead', 'post', '/shift-templates', { ...shift, startTime: '25:00' }).then((x) =>
        expect(x.status).toBe(400),
      );
      await send('hrhead', 'post', '/shift-templates', shift).then((x) => expect(x.status).toBe(409));
      expect((await get('off1', '/shift-templates')).body).toHaveLength(2);
    });
    it('schedules only visible, active employees at in-scope sites, from today on', async () => {
      const entry = (employee: string, site: string, d: string) => ({
        entries: [{ workDate: d, siteId: id(site), shiftTemplateId: shiftId, employeeId: id(employee) }],
      });
      const ok = await send('hr1', 'post', '/roster', entry('e2', 's1', day(1)));
      expect(ok.status).toBe(201);
      await send('hr1', 'post', '/roster', entry('e2', 's1', day(1))).then((r) => expect(r.status).toBe(201)); // idempotent
      await send('hr1', 'post', '/roster', entry('e2', 's2', day(1))).then((r) => expect(r.status).toBe(409));
      await send('hr1', 'post', '/roster', entry('e2', 's1', day(-1))).then((r) =>
        expect(r.status).toBe(400),
      );
      await send('hr1', 'post', '/roster', entry('e3', 's1', day(1))).then((r) => expect(r.status).toBe(400));
      await send('hr1', 'post', '/roster', entry('e2', 's3', day(1))).then((r) => expect(r.status).toBe(400));
      await send('hr1', 'post', '/roster', entry('e1', 's1', day(1))).then((r) => expect(r.status).toBe(400)); // e1 đã nghỉ ngang
      await send('off1', 'post', '/roster', entry('e5', 's1', day(1))).then((r) =>
        expect(r.status).toBe(403),
      );
      // dispatch active tới s1: hr1 xếp được người điều động
      await send('hr1', 'post', '/roster', entry('e5', 's1', day(1))).then((r) => expect(r.status).toBe(201));
    });
    it('lists per scope and cancels, but not past the range limit', async () => {
      const mine = await get('off1', `/roster?from=${day(0)}&to=${day(3)}`);
      expect(mine.body).toHaveLength(2);
      expect(await get('sc4', `/roster?from=${day(0)}&to=${day(3)}`).then((r) => r.body)).toHaveLength(0);
      await get('off1', `/roster?from=${day(0)}&to=${day(200)}`).then((r) => expect(r.status).toBe(400));
      await get('off1', `/roster?from=${day(0)}&to=${day(3)}&siteId=${id('s3')}`).then((r) =>
        expect(r.body).toEqual([]),
      );
      await send('sc4', 'delete', `/roster/${mine.body[0].id}`).then((r) => expect(r.status).toBe(403));
      await send('hrhead', 'delete', `/roster/${mine.body[0].id}`).then((r) => expect(r.status).toBe(204));
      expect(
        await get('off1', `/roster?from=${day(0)}&to=${day(3)}`).then((r) =>
          r.body.filter((x: { status: string }) => x.status === 'planned'),
        ),
      ).toHaveLength(1);
    });
  });

  it('keeps one intact audit chain across all writes, including parallel ones', async () => {
    const audit = app.get(AuditService);
    await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        audit.append({ actorUserId: null, action: 'test.parallel', entity: 'x', entityId: String(i) }),
      ),
    );
    const rows = await fx.db.auditLog.count();
    expect(rows).toBeGreaterThan(30);
    expect(await audit.verify()).toBeNull();
    const row = await fx.db.auditLog.findFirstOrThrow({ where: { action: 'employee.create' } });
    await fx.db.auditLog.update({ where: { id: row.id }, data: { entityId: 'tampered' } });
    expect(await audit.verify()).toBe(row.id);
  });
});
