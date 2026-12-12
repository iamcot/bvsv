import { lockDueDays } from '@bvsv/core';
import { hashPassword } from '@bvsv/db';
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
const D1 = '2026-12-10';
const D2 = '2026-12-11';

describe.skipIf(!hasDb)('timesheet grid, day trail and periods (real DB)', () => {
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

  beforeAll(async () => {
    fx = await seedFixture();
    const { db } = fx;
    const shift = await db.shiftTemplate.create({
      data: {
        code: 'NGAY12',
        name: 'Ngày 12h',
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
    const roster = async (emp: string, d: string) =>
      (fx.ids[`r_${emp}_${d}`] = (
        await db.rosterEntry.create({
          data: {
            employeeId: id(emp),
            siteId: id('s1'),
            shiftTemplateId: shift.id,
            workDate: new Date(`${d}T00:00:00Z`),
          },
        })
      ).id);
    await roster('e1', D1);
    await roster('e2', D1);
    await roster('e1', D2);
    const ev = (emp: string, kind: 'in' | 'out', at: string) =>
      db.attendanceEvent.create({
        data: {
          employeeId: id(emp),
          siteId: id('s1'),
          rosterEntryId: id(`r_${emp}_${D1}`),
          kind,
          method: 'qr',
          serverAt: new Date(at),
          actorUserId: id('u_off1'),
          idempotencyKey: `k-${emp}-${kind}-xxxxxxxx`,
        },
      });
    await ev('e1', 'in', '2026-12-10T00:00:00Z');
    await ev('e1', 'out', '2026-12-10T12:00:00Z');
    await db.holiday.create({ data: { date: new Date('2026-12-11T00:00:00Z'), name: 'Ngày thử' } });
    const role = await db.role.findUniqueOrThrow({ where: { code: 'field_officer' } });
    const off4 = await db.user.create({
      data: { username: 'off4', fullName: 'off4', passwordHash: await hashPassword(PASSWORD) },
    });
    await db.userRole.create({ data: { userId: off4.id, roleId: role.id, orgUnitId: id('cn3') } });
    await db.userSite.create({
      data: { userId: off4.id, siteId: id('s4'), fromDate: new Date('2025-01-01T00:00:00Z') },
    });
    await lockDueDays(db, clock.t);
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

  it('grid: per employee per day, totals, pending shifts, holidays; masked code without sensitive permission', async () => {
    const r = await get('hr1', `/timesheet?from=${D1}&to=${D2}`);
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(2);
    expect(r.body.holidays).toEqual([{ date: D2, name: 'Ngày thử', multiplier: 3 }]);
    const e1 = r.body.items.find(
      (x: { employee: { fullName: string } }) => x.employee.fullName === 'Nguyễn Văn An',
    );
    expect(e1.cells[D1][0]).toMatchObject({ shift: 'NGAY12', status: 'ok', workUnits: 1.5, locked: true });
    expect(e1.cells[D2][0]).toMatchObject({ status: 'pending', locked: false });
    expect(e1.totals).toMatchObject({ workUnits: 1.5, workedMinutes: 720, nightMinutes: 0, pendingCount: 1 });
    const e2 = r.body.items.find(
      (x: { employee: { fullName: string } }) => x.employee.fullName === 'Trần Thị Bình',
    );
    expect(e2.totals.absentCount).toBe(1);
    expect(e1.employee.code).toBe('001090000001');
    expect(e1.cells[D1][0].symbol).toBe('X');
    expect(e1.cells[D2][0].symbol).toBe('L'); // ngày lễ
    expect(e2.cells[D1][0].symbol).toBe('VC');
    const masked = await get('lead', `/timesheet?from=${D1}&to=${D2}`);
    expect(masked.body.items[0].employee.code).toMatch(/^•+\d{4}$/);
  });

  it('grid symbols: absence kinds, pending correction (GT), adjust events (BS)', async () => {
    const { db } = fx;
    const symbolOfE2 = async () =>
      (await get('hr1', `/timesheet?from=${D1}&to=${D1}&q=binh`)).body.items[0].cells[D1][0].symbol;
    const rid = id(`r_e2_${D1}`);
    for (const [absence, sym] of [
      ['sick', 'O'],
      ['unpaid', 'KL'],
      ['training', 'DT'],
      ['leave', 'P'],
    ] as const) {
      await db.rosterEntry.update({ where: { id: rid }, data: { absence } });
      expect(await symbolOfE2()).toBe(sym);
    }
    await db.rosterEntry.update({ where: { id: rid }, data: { absence: null } });
    const cr = await db.correctionRequest.create({
      data: {
        code: 'GT-SYM-1',
        employeeId: id('e2'),
        rosterEntryId: rid,
        proposed: {},
        workDate: new Date(`${D1}T00:00:00Z`),
        type: 'forgot_out',
        status: 'pending',
        reason: 'thử ký hiệu',
        createdBy: id('u_off1'),
      },
    });
    expect(await symbolOfE2()).toBe('GT');
    await db.correctionRequest.delete({ where: { id: cr.id } });
    expect(await symbolOfE2()).toBe('VC');
    await db.attendanceEvent.create({
      data: {
        employeeId: id('e1'),
        siteId: id('s1'),
        rosterEntryId: id(`r_e1_${D1}`),
        kind: 'adjust_out',
        method: 'manual',
        serverAt: new Date('2026-12-10T12:00:00Z'),
        actorUserId: id('u_off1'),
        idempotencyKey: 'k-adjust-sym-xxxxxxxx',
      },
    });
    const e1 = (await get('hr1', `/timesheet?from=${D1}&to=${D1}&q=An`)).body.items.find(
      (x: { employee: { fullName: string } }) => x.employee.fullName === 'Nguyễn Văn An',
    );
    expect(e1.cells[D1][0].symbol).toBe('BS');
  });

  it('grid respects scope, filters and the range limit', async () => {
    expect((await get('off1', `/timesheet?from=${D1}&to=${D2}`)).body.total).toBe(2);
    expect((await get('off4', `/timesheet?from=${D1}&to=${D2}`)).body.total).toBe(0);
    expect((await get('hr1', `/timesheet?from=${D1}&to=${D2}&q=binh`)).body.total).toBe(1);
    expect((await get('hr1', `/timesheet?from=${D1}&to=${D2}&siteId=${id('s3')}`)).status).toBe(404);
    expect((await get('hr1', `/timesheet?from=2026-01-01&to=2026-12-31`)).status).toBe(400);
    expect((await get('hr1', `/timesheet?from=${D1}&to=${D2}&page=1&pageSize=1`)).body.items).toHaveLength(1);
  });

  it('day trail names who punched, how, and whether a punch was voided', async () => {
    const r = await get('hr1', `/timesheet/trail?employeeId=${id('e1')}&workDate=${D1}`);
    expect(r.status).toBe(200);
    expect(
      r.body.shifts[0].events
        .filter((e: { kind: string }) => !e.kind.startsWith('adjust'))
        .map((e: { kind: string; method: string }) => `${e.kind}/${e.method}`),
    ).toEqual(['in/qr', 'out/qr']);
    expect(r.body.shifts[0].events[0].actor.fullName).toBe('off1');
    expect(r.body.shifts[0].day[0]).toMatchObject({ status: 'ok', locked: true });
    await get('off4', `/timesheet/trail?employeeId=${id('e1')}&workDate=${D1}`).then((x) =>
      expect(x.status).toBe(404),
    );
  });

  it('periods: permission, scope, overlap, then draft-close -> close with blockers', async () => {
    const body = { orgUnitId: id('mb'), fromDate: '2026-12-01', toDate: '2026-12-31' };
    await post('hr1', '/timesheet/periods', { ...body, orgUnitId: id('cn1') }).then((r) =>
      expect(r.status).toBe(403),
    ); // thiếu timesheet.close
    await post('hrhead', '/timesheet/periods', { ...body, orgUnitId: id('mn') }).then((r) =>
      expect(r.status).toBe(403),
    ); // ngoài phạm vi
    const p = await post('hrhead', '/timesheet/periods', body);
    expect(p.status).toBe(201);
    await post('hrhead', '/timesheet/periods', { ...body, fromDate: '2026-12-15' }).then((r) =>
      expect(r.status).toBe(409),
    );
    // ca ngày 11 chưa khóa nên chưa chốt nháp được
    await post('hrhead', `/timesheet/periods/${p.body.id}/draft-close`).then((r) =>
      expect([r.status, r.body.code]).toEqual([409, 'days_not_locked']),
    );
    await post('hrhead', `/timesheet/periods/${p.body.id}/close`).then((r) => expect(r.status).toBe(409)); // phải chốt nháp trước
    clock.t = new Date('2026-12-11T14:30:00Z');
    await lockDueDays(fx.db, clock.t);
    const blockers = await get('hrhead', `/timesheet/periods/${p.body.id}/blockers`);
    expect(blockers.body).toEqual({ unlockedDays: 0, pendingRequests: 0 });

    const draft = await post('hrhead', `/timesheet/periods/${p.body.id}/draft-close`);
    expect(draft.body.status).toBe('draft_closed');
    expect((await post('hrhead', `/timesheet/periods/${p.body.id}/reopen`)).body.status).toBe('open');
    await post('hrhead', `/timesheet/periods/${p.body.id}/draft-close`);

    // đơn đang chờ chặn chốt chính thức
    const req = await post('off1', '/requests', {
      employeeId: id('e1'),
      workDate: D2,
      type: 'other',
      proposed: { inAt: '2026-12-11T00:00:00.000Z' },
      reason: 'quên chấm vào ngày 11',
    });
    expect(req.status).toBe(201);
    await post('hrhead', `/timesheet/periods/${p.body.id}/close`).then((r) =>
      expect([r.status, r.body.code]).toEqual([409, 'pending_requests']),
    );
    await post('off1', `/requests/${req.body.id}/cancel`);

    const closed = await post('hrhead', `/timesheet/periods/${p.body.id}/close`);
    expect(closed.body.status).toBe('closed');
    expect(closed.body.closedBy).toBe(id('u_hrhead'));
    expect(await fx.db.attendanceDay.count({ where: { periodId: p.body.id } })).toBe(3);
    await post('hrhead', `/timesheet/periods/${p.body.id}/reopen`).then((r) => expect(r.status).toBe(409)); // đã chốt chính thức: không mở lại
    // sửa công sau chốt bị chặn
    await post('off1', '/requests', {
      employeeId: id('e1'),
      workDate: D1,
      type: 'other',
      proposed: { outAt: '2026-12-10T11:00:00.000Z' },
      reason: 'sửa sau khi đã chốt kỳ',
    }).then((r) => expect([r.status, r.body.code]).toEqual([409, 'period_closed']));
    expect((await get('hrhead', '/timesheet/periods')).body).toHaveLength(1);
  });
});
