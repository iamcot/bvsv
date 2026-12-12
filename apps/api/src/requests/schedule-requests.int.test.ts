import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';
import { Clock } from '../common/clock.js';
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
class TestClock extends Clock {
  t = new Date('2026-12-11T05:00:00Z');
  override now() {
    return this.t;
  }
}
const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe.skipIf(!hasDb)('leave and shift-swap requests (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const clock = new TestClock();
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
  const post = async (u: string, url: string, body: object = {}) =>
    request(app.getHttpServer())
      .post(url)
      .set(await auth(u))
      .send(body);
  const get = async (u: string, url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set(await auth(u));
  const entry = (emp: string, day: string) =>
    fx.db.rosterEntry.findFirstOrThrow({
      where: { employeeId: id(emp), workDate: d(day), shiftTemplateId: id('shift') },
    });

  beforeAll(async () => {
    fx = await seedFixture();
    const { db } = fx;
    const tpl = (code: string, start: string, end: string) =>
      db.shiftTemplate.create({
        data: {
          code,
          name: code,
          startTime: start,
          endTime: end,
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
    fx.ids.shift = (await tpl('NGAY', '07:00', '19:00')).id;
    fx.ids.shift2 = (await tpl('CHIEU', '13:00', '18:00')).id;
    await db.assignment.create({
      data: { employeeId: id('e2'), siteId: id('s1'), fromDate: d('2025-01-01') },
    });
    const ros = (emp: string, day: string) =>
      db.rosterEntry.create({
        data: { employeeId: id(emp), siteId: id('s1'), shiftTemplateId: id('shift'), workDate: d(day) },
      });
    await ros('e1', '2026-12-12');
    await ros('e1', '2026-12-13');
    await ros('e1', '2026-12-15');
    await ros('e2', '2026-12-12');
    await ros('e2', '2026-12-14');
    // Cán bộ chỉ huy s4 cũng là một nhân viên (e3, ngoài phạm vi của mình).
    await db.user.update({ where: { id: id('u_sc4') }, data: { employeeId: id('e3') } });
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(KV)
      .useValue(new MemoryKv())
      .overrideProvider(AUTH_CONFIG)
      .useValue(cfg)
      .overrideProvider(Clock)
      .useValue(clock)
      .compile();
    app = mod.createNestApplication();
    await app.init();
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  let leaveId = '';
  it('validates leave requests', async () => {
    const base = { employeeId: id('e1'), type: 'leave', proposed: {}, reason: 'về quê có việc gia đình' };
    expect(
      (await post('off1', '/requests', { ...base, workDate: '2026-12-10', toDate: '2026-12-12' })).body.code,
    ).toBe('leave_invalid');
    expect(
      (await post('off1', '/requests', { ...base, workDate: '2026-12-13', toDate: '2026-12-12' })).body.code,
    ).toBe('leave_invalid');
    const r = await post('off1', '/requests', { ...base, workDate: '2026-12-12', toDate: '2026-12-13' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ type: 'leave', toDate: '2026-12-13', status: 'pending' });
    leaveId = r.body.id;
    const dup = await post('off1', '/requests', { ...base, workDate: '2026-12-13', toDate: '2026-12-14' });
    expect(dup.status).toBe(409);
    const pending = await fx.db.notification.findMany({ where: { userId: id('u_hr1') } });
    expect(pending.some((n) => (n.payload as { kind?: string }).kind === 'request_pending')).toBe(true);
  });

  it('approving a leave marks the shifts P and opens cover requests', async () => {
    const r = await post('hr1', `/requests/${leaveId}/approve`, {});
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('approved');
    expect(r.body.outcome.entries).toHaveLength(2);
    for (const day of ['2026-12-12', '2026-12-13']) {
      const e = await entry('e1', day);
      expect(e.status).toBe('planned');
      expect(e.absence).toBe('leave');
      const alert = await fx.db.alert.findFirstOrThrow({
        where: { kind: 'staff_request', siteId: id('s1'), workDate: d(day) },
      });
      expect(alert.status).toBe('acknowledged');
      expect(alert.note).toContain('Nghỉ phép');
      // D11: mỗi ca trống thành một yêu cầu thay ca đang mở
      const rep = await fx.db.shiftReplacement.findFirstOrThrow({
        where: { rosterEntryId: (await entry('e1', day)).id },
      });
      expect(rep).toMatchObject({ status: 'open', source: 'leave_request', reason: 'leave' });
    }
    const notes = await fx.db.notification.findMany({ where: { userId: id('u_off1') } });
    expect(notes.some((n) => (n.payload as { kind?: string }).kind === 'roster_changed')).toBe(true);
  });

  it('new roster rows on an approved leave day are marked P', async () => {
    const r = await post('hr1', '/roster', {
      entries: [
        { workDate: '2026-12-13', siteId: id('s1'), shiftTemplateId: id('shift2'), employeeId: id('e1') },
      ],
    });
    expect(r.status).toBe(201);
    const row = await fx.db.rosterEntry.findUniqueOrThrow({ where: { id: r.body.ids[0] } });
    expect(row.absence).toBe('leave');
  });

  it('swap requests: validation, approval moves both shifts', async () => {
    const e2a = await entry('e2', '2026-12-14');
    const e1b = await entry('e1', '2026-12-15');
    const clash = await post('off1', '/requests', {
      employeeId: id('e2'),
      workDate: '2026-12-12',
      rosterEntryId: (await entry('e2', '2026-12-12')).id,
      type: 'swap',
      proposed: { toEmployeeId: id('e1') },
      reason: 'đổi ca vì việc riêng',
    });
    expect(clash.body.code).toBe('already_rostered');
    const r = await post('off1', '/requests', {
      employeeId: id('e2'),
      workDate: '2026-12-14',
      rosterEntryId: e2a.id,
      type: 'swap',
      proposed: { toEmployeeId: id('e1'), backRosterEntryId: e1b.id },
      reason: 'đổi ca vì việc riêng',
    });
    expect(r.status).toBe(201);
    const list = await get('off1', '/requests?view=mine');
    const row = list.body.items.find((x: { id: string }) => x.id === r.body.id);
    expect(row.swap.toEmployee.fullName).toBe('Nguyễn Văn An');
    expect(row.swap.back.workDate).toBe('2026-12-15');

    const ok = await post('hr1', `/requests/${r.body.id}/approve`, {});
    expect(ok.status).toBe(200);
    expect((await entry('e2', '2026-12-14')).absence).toBe('swapped');
    expect((await entry('e1', '2026-12-14')).source).toBe('swap');
    expect((await entry('e1', '2026-12-15')).status).toBe('cancelled');
    expect((await entry('e2', '2026-12-15')).status).toBe('planned');
  });

  it('a commander can file for themself, not for people outside their scope', async () => {
    const base = { type: 'leave', workDate: '2026-12-20', proposed: {}, reason: 'nghỉ phép năm' };
    expect((await post('sc4', '/requests', { ...base, employeeId: id('e3') })).status).toBe(201);
    expect((await post('sc4', '/requests', { ...base, employeeId: id('e1') })).status).toBe(404);
    const staff = await get('sc4', '/staff/mine');
    expect(staff.status).toBe(200);
    const names = staff.body.items.map((x: { fullName: string; self: boolean }) => [x.fullName, x.self]);
    expect(names).toContainEqual(['Lê Văn Cường', true]);
    expect(names).toContainEqual(['Phạm Thị Dung', false]);
  });

  it('staff list shows shifts and pending requests', async () => {
    const r = await get('off1', '/staff/mine');
    const e1 = r.body.items.find((x: { id: string }) => x.id === id('e1'));
    expect(e1.shifts.find((s: { workDate: string }) => s.workDate === '2026-12-12').absence).toBe('leave');
    expect(r.body.items.some((x: { id: string }) => x.id === id('e3'))).toBe(false);
  });
  it('leave with leaveKind sets the matching absence and a leave day status', async () => {
    const made = await post('hr1', '/roster', {
      entries: [
        { workDate: '2026-12-20', siteId: id('s1'), shiftTemplateId: id('shift2'), employeeId: id('e2') },
      ],
    });
    expect(made.status).toBe(201);
    const bad = await post('off1', '/requests', {
      employeeId: id('e2'),
      type: 'leave',
      workDate: '2026-12-20',
      toDate: '2026-12-20',
      proposed: { leaveKind: 'nope' },
      reason: 'ốm phải nghỉ một ngày',
    });
    expect(bad.status).toBe(400);
    const r = await post('off1', '/requests', {
      employeeId: id('e2'),
      type: 'leave',
      workDate: '2026-12-20',
      toDate: '2026-12-20',
      proposed: { leaveKind: 'sick' },
      reason: 'ốm phải nghỉ một ngày',
    });
    expect(r.status).toBe(201);
    expect((await post('hr1', `/requests/${r.body.id}/approve`, {})).status).toBe(200);
    const byId = () => fx.db.rosterEntry.findUniqueOrThrow({ where: { id: made.body.ids[0] } });
    expect((await byId()).absence).toBe('sick');
    const m = await post('off1', `/attendance/roster/${made.body.ids[0]}/absence`, { kind: 'training' });
    expect(m.status).toBeLessThan(300);
    expect((await byId()).absence).toBe('training');
  });
});
