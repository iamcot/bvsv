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

describe.skipIf(!hasDb)('move / delete sites and customers (real DB)', () => {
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
  const http = () => request(app.getHttpServer());
  const patch = async (u: string, url: string, body: object) =>
    http()
      .patch(url)
      .set(await auth(u))
      .send(body);
  const del = async (u: string, url: string) =>
    http()
      .delete(url)
      .set(await auth(u));
  const post = async (u: string, url: string, body: object) =>
    http()
      .post(url)
      .set(await auth(u))
      .send(body);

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

  const newSite = async (code: string) =>
    (
      await post('hr1', '/sites', {
        customerId: id('acb'),
        code,
        orgUnitId: id('cn1'),
        name: `MT ${code}`,
        groupName: 'Nhóm cũ',
      })
    ).body;

  it('moves a site to another customer: admin only, target must exist, group cleared, audited', async () => {
    const s = await newSite('MV-1');
    expect(s.groupName).toBe('Nhóm cũ');
    expect((await patch('hr1', `/sites/${s.id}`, { customerId: id('vcb') })).status).toBe(403);
    expect((await patch('admin', `/sites/${s.id}`, { customerId: id('s1') })).status).toBe(404);
    const ok = await patch('admin', `/sites/${s.id}`, { customerId: id('vcb') });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ customerId: id('vcb'), groupName: null });
    // gửi lại cùng khách hàng (không đổi) thì ai có quyền ghi cũng sửa được các trường khác
    expect((await patch('hr1', `/sites/${s.id}`, { customerId: id('vcb'), name: 'Tên khác' })).status).toBe(
      200,
    );
    const log = await fx.db.auditLog.findFirst({ where: { action: 'site.update', entityId: s.id } });
    expect(log).not.toBeNull();
  });

  it('deletes an empty site together with its empty posts', async () => {
    const s = await newSite('DEL-1');
    await post('hr1', `/sites/${s.id}/posts`, { name: 'Cổng' }).then((r) => expect(r.status).toBe(201));
    expect((await del('off1', `/sites/${s.id}`)).status).toBe(403);
    expect((await del('hr1', `/sites/${id('s3')}`)).status).toBe(404); // ngoài phạm vi
    expect((await del('hr1', `/sites/${s.id}`)).status).toBe(204);
    expect(await fx.db.site.count({ where: { id: s.id } })).toBe(0);
    expect(await fx.db.post.count({ where: { siteId: s.id } })).toBe(0);
    expect(
      (
        await http()
          .get(`/sites/${s.id}`)
          .set(await auth('hr1'))
      ).status,
    ).toBe(404);
    expect(await fx.db.auditLog.count({ where: { action: 'site.delete', entityId: s.id } })).toBe(1);
  });

  it('refuses to delete a site that still has data and names what is linked', async () => {
    const r = await del('admin', `/sites/${id('s1')}`);
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('has_children');
    expect(r.body.message).toMatch(/nhân viên biên chế|cán bộ được giao/);
    expect(await fx.db.site.count({ where: { id: id('s1') } })).toBe(1);

    const s = await newSite('DEL-2');
    const post1 = (await post('hr1', `/sites/${s.id}/posts`, { name: 'Kho' })).body;
    await fx.db.shiftTemplate.create({
      data: {
        code: 'X',
        name: 'X',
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
    const shift = await fx.db.shiftTemplate.findFirstOrThrow({ where: { code: 'X' } });
    await fx.db.postRequirement.create({
      data: {
        postId: post1.id,
        shiftTemplateId: shift.id,
        weekdays: [1],
        headcount: 1,
        fromDate: new Date('2026-01-01T00:00:00Z'),
      },
    });
    const withReq = await del('admin', `/sites/${s.id}`);
    expect(withReq.status).toBe(409);
    expect(withReq.body.message).toContain('định biên');
    await fx.db.postRequirement.deleteMany({ where: { postId: post1.id } });
    expect((await del('admin', `/sites/${s.id}`)).status).toBe(204);
  });

  it('force-deletes a site with its linked data: admin only, preview lists counts, code must be retyped', async () => {
    const s = await newSite('FORCE-1');
    const post1 = (await post('hr1', `/sites/${s.id}/posts`, { name: 'Cổng' })).body;
    const shift =
      (await fx.db.shiftTemplate.findFirst({ where: { code: 'X' } })) ??
      (await fx.db.shiftTemplate.create({
        data: {
          code: 'X',
          name: 'X',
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
      }));
    await fx.db.postRequirement.create({
      data: {
        postId: post1.id,
        shiftTemplateId: shift.id,
        weekdays: [1],
        headcount: 1,
        fromDate: new Date('2026-01-01T00:00:00Z'),
      },
    });
    const url = `/sites/${s.id}/force-delete`;
    const get = async (u: string) =>
      http()
        .get(url)
        .set(await auth(u));
    expect((await get('hr1')).status).toBe(403); // không phải admin
    expect((await post('hr1', url, { confirmCode: s.code })).status).toBe(403);
    const pv = await get('admin');
    expect(pv.status).toBe(200);
    expect(pv.body.canForce).toBe(true);
    expect(pv.body.items.map((i: { label: string }) => i.label)).toEqual(
      expect.arrayContaining(['Định biên', 'Vị trí gác']),
    );
    expect((await post('admin', url, { confirmCode: 'SAI-MA' })).status).toBe(409);
    expect(await fx.db.site.count({ where: { id: s.id } })).toBe(1);
    expect((await post('admin', url, { confirmCode: s.code.toLowerCase() })).status).toBe(200);
    expect(await fx.db.site.count({ where: { id: s.id } })).toBe(0);
    expect(await fx.db.post.count({ where: { siteId: s.id } })).toBe(0);
    expect(await fx.db.postRequirement.count({ where: { postId: post1.id } })).toBe(0);
    expect(await fx.db.auditLog.count({ where: { action: 'site.force_delete', entityId: s.id } })).toBe(1);
  });

  describe('force delete safety', () => {
    const day = new Date('2026-12-10T00:00:00Z');
    let shiftId = '';
    beforeAll(async () => {
      shiftId = (
        await fx.db.shiftTemplate.upsert({
          where: { code: 'FS' },
          update: {},
          create: {
            code: 'FS',
            name: 'FS',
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
        })
      ).id;
    });
    const forceUrl = (sid: string) => `/sites/${sid}/force-delete`;
    const preview = async (sid: string) =>
      http()
        .get(forceUrl(sid))
        .set(await auth('admin'));
    let seq = 0;
    const roster = (siteId: string) =>
      fx.db.rosterEntry.create({
        data: {
          employeeId: id('e1'),
          siteId,
          shiftTemplateId: shiftId,
          workDate: new Date(day.getTime() + ++seq * 86_400_000),
        },
      });
    const event = (siteId: string, rosterEntryId: string, key: string) =>
      fx.db.attendanceEvent.create({
        data: {
          employeeId: id('e1'),
          siteId,
          rosterEntryId,
          kind: 'in',
          method: 'manual',
          serverAt: new Date('2026-12-10T00:05:00Z'),
          actorUserId: id('u_off1'),
          idempotencyKey: key,
        },
      });
    const blocked = async (sid: string, label: RegExp) => {
      const pv = await preview(sid);
      expect(pv.status).toBe(200);
      expect(pv.body.canForce).toBe(false);
      expect(pv.body.blockers.join(' ')).toMatch(label);
      const r = await post('admin', forceUrl(sid), { confirmCode: pv.body.code });
      expect(r.status).toBe(409);
      expect(r.body.code).toBe('force_blocked');
      expect(await fx.db.site.count({ where: { id: sid } })).toBe(1);
    };

    it('is blocked once the site has attendance events', async () => {
      const s = await newSite('FB-EVT');
      const r = await roster(s.id);
      await event(s.id, r.id, 'force-block-event-0000001');
      await blocked(s.id, /Lượt chấm công/);
      expect(await fx.db.rosterEntry.count({ where: { siteId: s.id } })).toBe(1);
    });

    it('is blocked by a locked attendance day, without any event', async () => {
      const s = await newSite('FB-LOCK');
      await fx.db.attendanceDay.create({
        data: {
          employeeId: id('e1'),
          workDate: day,
          siteId: s.id,
          shiftTemplateId: shiftId,
          status: 'ok',
          lockedAt: new Date(),
          computedAt: new Date(),
        },
      });
      await blocked(s.id, /Công ngày đã khóa/);
      expect(await fx.db.attendanceDay.count({ where: { siteId: s.id } })).toBe(1);
    });

    it('is blocked by an approved acceptance report but not by a draft one', async () => {
      const s = await newSite('FB-ACC');
      const contract = await fx.db.contract.create({
        data: {
          number: 'FB-ACC-HD',
          customerId: id('acb'),
          orgUnitId: id('cn1'),
          startDate: new Date('2026-01-01T00:00:00Z'),
          endDate: new Date('2026-12-31T00:00:00Z'),
        },
      });
      const report = await fx.db.acceptanceReport.create({
        data: {
          contractId: contract.id,
          siteId: s.id,
          month: '2026-11',
          status: 'approved',
          requiredHours: 100,
          actualHours: 100,
          amount: 1000,
          vatPercent: 8,
          vatAmount: 80,
          total: 1080,
          detail: [],
          computedAt: new Date(),
        },
      });
      await blocked(s.id, /nghiệm thu/);
      await fx.db.acceptanceReport.update({ where: { id: report.id }, data: { status: 'draft' } });
      expect((await preview(s.id)).body.canForce).toBe(true);
    });

    it('only removes the target site: another site and shared employees stay intact', async () => {
      const a = await newSite('ISO-A');
      const b = await newSite('ISO-B');
      for (const sid of [a.id, b.id]) {
        await post('hr1', `/sites/${sid}/posts`, { name: 'Cổng' });
        await roster(sid);
        await fx.db.alert.create({ data: { kind: 'post_gap', siteId: sid, workDate: day } });
        await fx.db.siteCost.create({
          data: { siteId: sid, month: '2026-12', category: 'other', amount: 1 },
        });
      }
      const count = async (sid: string) => ({
        posts: await fx.db.post.count({ where: { siteId: sid } }),
        roster: await fx.db.rosterEntry.count({ where: { siteId: sid } }),
        alerts: await fx.db.alert.count({ where: { siteId: sid } }),
        costs: await fx.db.siteCost.count({ where: { siteId: sid } }),
      });
      const beforeB = await count(b.id);
      const employees = await fx.db.employee.count();
      const sites = await fx.db.site.count();
      expect((await post('admin', forceUrl(a.id), { confirmCode: a.code })).status).toBe(200);
      expect(await count(a.id)).toEqual({ posts: 0, roster: 0, alerts: 0, costs: 0 });
      expect(await count(b.id)).toEqual(beforeB);
      expect(beforeB.roster).toBe(1);
      expect(await fx.db.employee.count()).toBe(employees);
      expect(await fx.db.site.count()).toBe(sites - 1);
      expect(await fx.db.site.count({ where: { id: b.id } })).toBe(1);
    });

    it('is blocked when another site data points at its shifts', async () => {
      const s = await newSite('FB-XREF');
      const other = await newSite('FB-XREF2');
      const r = await roster(s.id);
      await event(other.id, r.id, 'force-xref-event-0000001');
      await blocked(s.id, /mục tiêu khác/);
      const ev = await fx.db.attendanceEvent.findFirstOrThrow({ where: { siteId: other.id } });
      expect(ev.rosterEntryId).toBe(r.id);
    });

    it('rolls everything back when a step fails midway', async () => {
      const s = await newSite('RB-1');
      await post('hr1', `/sites/${s.id}/posts`, { name: 'Cổng' });
      await roster(s.id);
      await fx.db.alert.create({ data: { kind: 'post_gap', siteId: s.id, workDate: day } });
      // Bước cuối (xóa mục tiêu) lỗi: mọi bước xóa trước đó phải được hoàn tác.
      // Dùng bảng có khóa ngoại RESTRICT trỏ tới sites (portable MySQL 8 và MariaDB; trigger không chạy được qua prepared statement của MySQL).
      await fx.db.$executeRawUnsafe('DROP TABLE IF EXISTS `rb_blocker`');
      await fx.db.$executeRawUnsafe(
        'CREATE TABLE `rb_blocker` (`site_id` CHAR(36) NOT NULL, CONSTRAINT `rb_blocker_fk` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT)',
      );
      await fx.db.$executeRawUnsafe('INSERT INTO `rb_blocker` (`site_id`) VALUES (?)', s.id);
      try {
        const res = await post('admin', forceUrl(s.id), { confirmCode: s.code });
        expect(res.status).toBeGreaterThanOrEqual(400);
      } finally {
        await fx.db.$executeRawUnsafe('DROP TABLE IF EXISTS `rb_blocker`');
      }
      expect(await fx.db.site.count({ where: { id: s.id } })).toBe(1);
      expect(await fx.db.alert.count({ where: { siteId: s.id } })).toBe(1);
      expect(await fx.db.post.count({ where: { siteId: s.id } })).toBe(1);
      expect(await fx.db.rosterEntry.count({ where: { siteId: s.id } })).toBe(1);
      expect(await fx.db.auditLog.count({ where: { action: 'site.force_delete', entityId: s.id } })).toBe(0);
    });
  });

  it('deletes a customer only when it has no sites', async () => {
    const full = await del('admin', `/customers/${id('acb')}`);
    expect(full.status).toBe(409);
    expect(full.body.code).toBe('has_children');
    const c = (await post('hrhead', '/customers', { code: 'TRONG', name: 'Khách trống' })).body;
    expect((await del('off1', `/customers/${c.id}`)).status).toBe(403);
    expect((await del('hrhead', `/customers/${c.id}`)).status).toBe(204);
    expect(await fx.db.customer.count({ where: { id: c.id } })).toBe(0);
    expect(await fx.db.auditLog.count({ where: { action: 'customer.delete', entityId: c.id } })).toBe(1);
    expect((await del('hrhead', `/customers/${c.id}`)).status).toBe(404);
  });
});
