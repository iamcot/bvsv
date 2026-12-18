import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scanReminders } from '@bvsv/core';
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

describe.skipIf(!hasDb)('customer profile and reminders (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const tokens = new Map<string, string>();
  const id = (k: string) => fx.ids[k] as string;
  const http = () => request(app.getHttpServer());
  const auth = async (u: string) => {
    if (!tokens.has(u))
      tokens.set(
        u,
        (await http().post('/auth/login').send({ username: u, password: PASSWORD }).expect(200)).body
          .accessToken,
      );
    return { Authorization: `Bearer ${tokens.get(u)}` };
  };
  const call = async (m: 'get' | 'post' | 'put' | 'delete', u: string, url: string, body?: object) => {
    const req = http()[m](url);
    return req.set(await auth(u)).send(body);
  };
  const inbox = (userId: string) =>
    fx.db.notification.count({ where: { userId, payload: { path: '$.kind', equals: 'reminder' } } });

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

  it('saving a birthday creates a yearly reminder that notifies admins once, and clearing removes it', async () => {
    const put = await call('put', 'hr1', `/customers/${id('acb')}/profile`, {
      birthdayOf: 'Giám đốc Nguyễn Văn A',
      birthDay: 1,
      birthMonth: 1,
      birthYear: 1980,
      leadDays: 1,
    });
    expect(put.status).toBe(200);
    expect(put.body.reminderId).toBeTruthy();
    const list = await call('get', 'hr1', `/reminders?subjectType=customer&subjectId=${id('acb')}`);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ kind: 'birthday', repeat: 'yearly', leadDays: 1 });

    // 31/12 08:00 giờ VN: đã tới giờ nhắc (nhắc trước 1 ngày so với 1/1 08:00)
    const before = new Date('2026-12-31T00:59:00Z');
    const at = new Date('2026-12-31T01:00:00Z');
    expect((await scanReminders(fx.db, before)).sent).toBe(0);
    expect((await scanReminders(fx.db, at)).sent).toBe(1);
    expect(await inbox(id('u_admin'))).toBe(1);
    expect(await inbox(id('u_hr1'))).toBe(0); // chưa cấu hình làm người nhận
    expect((await scanReminders(fx.db, at)).sent).toBe(0); // chạy lại không báo trùng
    const n = await fx.db.notification.findFirstOrThrow({
      where: { userId: id('u_admin'), payload: { path: '$.kind', equals: 'reminder' } },
    });
    expect(n.payload).toMatchObject({ reminderKind: 'birthday', toDate: '2027-01-01', count: 1 });

    // năm sau nhắc lại
    expect((await scanReminders(fx.db, new Date('2027-12-31T02:00:00Z'))).sent).toBe(1);

    expect((await call('put', 'hr1', `/customers/${id('acb')}/profile`, { leadDays: 1 })).status).toBe(200);
    expect(
      (await call('get', 'hr1', `/reminders?subjectType=customer&subjectId=${id('acb')}`)).body,
    ).toHaveLength(0);
  });

  it('rejects an invalid birthday', async () => {
    const r = await call('put', 'hr1', `/customers/${id('acb')}/profile`, {
      birthDay: 31,
      birthMonth: 4,
      leadDays: 1,
    });
    expect(r.status).toBe(400);
  });

  it('custom reminder goes to configured recipients; config is admin only', async () => {
    expect((await call('get', 'hr1', '/reminder-config')).status).toBe(403);
    const cfgRes = await call('put', 'admin', '/reminder-config', {
      includeAdmins: false,
      userIds: [id('u_lead')],
    });
    expect(cfgRes.status).toBe(200);
    const created = await call('post', 'hr1', '/reminders', {
      subjectType: 'customer',
      subjectId: id('acb'),
      title: 'Gửi quà tết',
      eventDate: '2027-02-05',
      eventTime: '09:00',
      repeat: 'none',
      leadDays: 0,
      leadHours: 3,
      recipientIds: [id('u_hr1')],
    });
    expect(created.status).toBe(201);
    // 5/2 09:00 VN trừ 3 giờ = 06:00 VN = 23:00Z ngày 4/2
    const lead = await inbox(id('u_lead'));
    const hr = await inbox(id('u_hr1'));
    const adm = await inbox(id('u_admin'));
    expect((await scanReminders(fx.db, new Date('2027-02-04T22:59:00Z'))).sent).toBe(0);
    expect((await scanReminders(fx.db, new Date('2027-02-04T23:00:00Z'))).sent).toBe(1);
    expect(await inbox(id('u_lead'))).toBe(lead + 1);
    expect(await inbox(id('u_hr1'))).toBe(hr + 1);
    expect(await inbox(id('u_admin'))).toBe(adm); // admin tắt trong cấu hình
    // việc một lần đã qua không nhắc nữa
    expect((await scanReminders(fx.db, new Date('2027-03-01T00:00:00Z'))).sent).toBe(0);
  });
});
