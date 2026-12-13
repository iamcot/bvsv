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
