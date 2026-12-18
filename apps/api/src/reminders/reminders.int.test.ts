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

  const typeId = async (code: string) =>
    ((await call('get', 'hr1', '/customer-field-types')).body as { id: string; code: string }[]).find(
      (t) => t.code === code,
    )!.id;

  it('a date field with remind creates a yearly reminder that notifies admins once; removing the field removes it', async () => {
    const birthday = await typeId('birthday');
    const phone = await typeId('direct_phone');
    const put = await call('put', 'hr1', `/customers/${id('acb')}/profile`, {
      fields: [
        {
          typeId: birthday,
          label: 'Giám đốc Nguyễn Văn A',
          value: '1980-01-01',
          remind: true,
          remindRepeat: 'yearly',
          remindLeadDays: 1,
        },
        { typeId: phone, value: '0903 123 456' },
      ],
    });
    expect(put.status).toBe(200);
    expect(put.body.fields).toHaveLength(2);
    const list = await call('get', 'hr1', `/reminders?subjectType=customer&subjectId=${id('acb')}`);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({
      kind: 'field',
      repeat: 'yearly',
      leadDays: 1,
      title: 'Sinh nhật · Giám đốc Nguyễn Văn A',
    });

    const before = new Date('2026-12-31T00:59:00Z');
    const at = new Date('2026-12-31T01:00:00Z');
    expect((await scanReminders(fx.db, before)).sent).toBe(0);
    expect((await scanReminders(fx.db, at)).sent).toBe(1);
    expect(await inbox(id('u_admin'))).toBe(1);
    expect(await inbox(id('u_hr1'))).toBe(0);
    expect((await scanReminders(fx.db, at)).sent).toBe(0);
    const n = await fx.db.notification.findFirstOrThrow({
      where: { userId: id('u_admin'), payload: { path: '$.kind', equals: 'reminder' } },
    });
    expect(n.payload).toMatchObject({
      toDate: '2027-01-01',
      count: 1,
      note: 'Giám đốc Nguyễn Văn A · 47 tuổi',
    });
    expect((await scanReminders(fx.db, new Date('2027-12-31T02:00:00Z'))).sent).toBe(1);

    // sửa bằng id, tắt nhắc: việc nhắc biến mất, giá trị còn
    const f = put.body.fields.find((x: { typeCode: string }) => x.typeCode === 'birthday');
    const off = await call('put', 'hr1', `/customers/${id('acb')}/profile`, {
      fields: [{ id: f.id, typeId: birthday, label: f.label, value: f.value, remind: false }],
    });
    expect(off.body.fields).toHaveLength(1);
    expect(
      (await call('get', 'hr1', `/reminders?subjectType=customer&subjectId=${id('acb')}`)).body,
    ).toHaveLength(0);
    expect(
      (await call('put', 'hr1', `/customers/${id('acb')}/profile`, { fields: [] })).body.fields,
    ).toHaveLength(0);
  });

  it('rejects bad values and reminders on non-date types', async () => {
    const birthday = await typeId('birthday');
    const phone = await typeId('direct_phone');
    const bad = (fields: object[]) => call('put', 'hr1', `/customers/${id('acb')}/profile`, { fields });
    expect((await bad([{ typeId: birthday, value: '04-31' }])).status).toBe(400);
    expect((await bad([{ typeId: phone, value: 'abc' }])).status).toBe(400);
    expect((await bad([{ typeId: phone, value: '0903123456', remind: true }])).status).toBe(400);
  });

  it('field types: only admin edits, used types cannot be deleted', async () => {
    const body = { code: 'khac', label: 'Khác', dataType: 'text' };
    expect((await call('post', 'hr1', '/customer-field-types', body)).status).toBe(403);
    expect(
      (await call('post', 'hr1', '/customer-field-types', { ...body, dataType: 'text', remindable: true }))
        .status,
    ).toBe(403);
    const ok = await call('post', 'admin', '/customer-field-types', body);
    expect(ok.status).toBe(201);
    expect(
      (
        await call('post', 'admin', '/customer-field-types', {
          ...body,
          dataType: 'text',
          remindable: true,
          code: 'khac2',
        })
      ).status,
    ).toBe(400);
    expect((await call('delete', 'admin', `/customer-field-types/${ok.body.id}`)).status).toBe(204);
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
