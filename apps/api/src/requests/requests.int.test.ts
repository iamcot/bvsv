import { lockDueDays } from '@bvsv/core';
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
const WD = '2026-12-10';

describe.skipIf(!hasDb)('correction requests and multi-level approval (real DB)', () => {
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
  const day = (emp: string) => fx.db.attendanceDay.findFirstOrThrow({ where: { employeeId: id(emp) } });

  beforeAll(async () => {
    process.env.REQUEST_MAX_AGE_DAYS = '10';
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
    fx.ids.shift = shift.id;
    const wd = new Date(`${WD}T00:00:00Z`);
    for (const e of ['e1', 'e2'])
      fx.ids[`r_${e}`] = (
        await db.rosterEntry.create({
          data: { employeeId: id(e), siteId: id('s1'), shiftTemplateId: shift.id, workDate: wd },
        })
      ).id;
    await db.attendanceEvent.create({
      data: {
        employeeId: id('e1'),
        siteId: id('s1'),
        rosterEntryId: id('r_e1'),
        kind: 'in',
        method: 'qr',
        serverAt: new Date('2026-12-10T00:00:00Z'),
        actorUserId: id('u_off1'),
        idempotencyKey: 'seed-e1-in-xxxxxxxx',
      },
    });
    await db.assignment.create({
      data: { employeeId: id('e2'), siteId: id('s1'), fromDate: new Date('2025-01-01T00:00:00Z') },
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

  const forgotOut = (u: string, extra: object = {}) =>
    post(u, '/requests', {
      employeeId: id('e1'),
      workDate: WD,
      type: 'forgot_out',
      proposed: { outAt: '2026-12-10T12:00:00.000Z' },
      reason: 'quên chấm ra do giao ca muộn',
      ...extra,
    });
  let reqId = '';

  it('starts from a locked, incomplete day', async () => {
    const d = await day('e1');
    expect(d.status).toBe('missing_out');
    expect(d.lockedAt).not.toBeNull();
    expect((await day('e2')).status).toBe('absent');
  });

  it('validates who, when and what can be requested', async () => {
    await post('off1', '/requests', {
      employeeId: id('e3'),
      workDate: WD,
      type: 'forgot_out',
      proposed: { outAt: '2026-12-10T12:00:00.000Z' },
      reason: 'quên chấm ra',
    }).then((r) => expect(r.status).toBe(404));
    await forgotOut('off1', { workDate: '2026-11-20' }).then((r) => expect(r.body.code).toBe('too_old'));
    await forgotOut('off1', { workDate: '2026-12-12' }).then((r) => expect(r.body.code).toBe('future_date'));
    await forgotOut('off1', { proposed: {} }).then((r) => expect(r.body.code).toBe('proposed_invalid'));
    await forgotOut('off1', { proposed: { outAt: '2026-12-12T12:00:00.000Z' } }).then((r) =>
      expect(r.body.code).toBe('proposed_out_of_range'),
    );
    await forgotOut('off1', { reason: 'x' }).then((r) => expect(r.body.code).toBe('reason_required'));
    await forgotOut('acct').then((r) => expect(r.status).toBe(403)); // kế toán không có requests.write
  });

  it('files a request that waits for the first approval level', async () => {
    const r = await forgotOut('off1');
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ status: 'pending', steps: ['hr_branch'], awaitingRole: 'hr_branch' });
    expect(r.body.code).toMatch(/^GT\d{4}-[A-Z0-9]{6}$/);
    reqId = r.body.id;
    // Người duyệt bước đầu (hành chính chi nhánh) được báo; người lập và cấp trên chưa tới bước thì không.
    const pending = await fx.db.notification.findMany({
      where: { payload: { path: '$.requestId', equals: reqId } },
    });
    expect(pending.map((x) => x.userId)).toEqual([id('u_hr1')]);
    expect(pending[0]!.payload).toMatchObject({ kind: 'request_pending', code: r.body.code });
    await forgotOut('off1').then((x) => expect([x.status, x.body.code]).toEqual([409, 'duplicate']));
    await get('sc4', `/requests/${reqId}`).then((x) => expect(x.status).toBe(404));
    expect(
      (await get('hr1', '/requests?view=to_approve')).body.items.map((x: { id: string }) => x.id),
    ).toContain(reqId);
    expect(
      (await get('hrhead', '/requests?view=to_approve')).body.items.map((x: { id: string }) => x.id),
    ).not.toContain(reqId);
  });

  it('only the right role in the right branch may approve, never the requester', async () => {
    await post('off1', `/requests/${reqId}/approve`).then((r) => expect(r.status).toBe(403)); // thiếu requests.approve
    await post('hrhead', `/requests/${reqId}/approve`).then((r) => expect(r.status).toBe(403)); // sai vai trò ở bước này
    const own = await post('hr1', '/requests', {
      employeeId: id('e2'),
      workDate: WD,
      type: 'other',
      proposed: { inAt: '2026-12-10T00:00:00.000Z', outAt: '2026-12-10T12:00:00.000Z' },
      reason: 'hành chính tự lập đơn',
    });
    expect(own.status).toBe(201);
    await post('hr1', `/requests/${own.body.id}/approve`).then((r) => expect(r.status).toBe(403)); // không tự duyệt
    fx.ids.own = own.body.id;
  });

  it('approval creates adjustment events, recomputes the locked day, and keeps the original untouched', async () => {
    const r = await post('hr1', `/requests/${reqId}/approve`, { note: 'đã đối chiếu với chỉ huy ca' });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('approved');
    expect(r.body.actions.map((x: { action: string }) => x.action)).toEqual(['approve']);
    expect(r.body.adjustments.map((x: { kind: string }) => x.kind)).toEqual(['adjust_out']);
    const d = await day('e1');
    expect(d.status).toBe('ok');
    expect(d.outAt).toEqual(new Date('2026-12-10T12:00:00Z'));
    expect(d.lockedAt).not.toBeNull(); // vẫn khóa, chỉ đổi bằng sự kiện điều chỉnh
    const evs = await fx.db.attendanceEvent.findMany({
      where: { employeeId: id('e1') },
      orderBy: { serverAt: 'asc' },
    });
    expect(evs.map((e) => e.kind)).toEqual(['in', 'adjust_out']);
    expect(evs[1]).toMatchObject({ method: 'adjust', requestId: reqId, actorUserId: id('u_hr1') });
    await post('hr1', `/requests/${reqId}/approve`).then((x) => expect(x.status).toBe(409));
    const n = await fx.db.notification.findMany({ where: { userId: id('u_off1') } });
    expect(n).toHaveLength(1);
    // lượt gốc vẫn bất biến
    await expect(
      fx.db.attendanceEvent.update({ where: { id: evs[0]!.id }, data: { note: 'x' } }),
    ).rejects.toThrow();
  });

  it('wrong person: approval voids the mistaken punch via an event', async () => {
    const original = await fx.db.attendanceEvent.findFirstOrThrow({
      where: { employeeId: id('e1'), kind: 'in' },
    });
    const r = await post('off1', '/requests', {
      employeeId: id('e1'),
      workDate: WD,
      type: 'wrong_person',
      proposed: { voidEventId: original.id },
      reason: 'chấm nhầm thẻ của người khác',
    });
    expect(r.status).toBe(201);
    await post('admin', `/requests/${r.body.id}/approve`).then((x) => expect(x.status).toBe(200)); // admin duyệt thay bước
    const ev = await fx.db.attendanceEvent.findFirstOrThrow({
      where: { employeeId: id('e1'), kind: 'void' },
    });
    expect(ev).toMatchObject({ voidsEventId: original.id, method: 'adjust' });
    expect((await day('e1')).status).toBe('missing_in');
  });

  it('old requests need the second level; levels are enforced in order', async () => {
    clock.t = new Date('2026-12-14T05:00:00Z'); // 4 ngày sau ngày công > ngưỡng 3
    const rec = await post('off1', '/requests', {
      employeeId: id('e2'),
      workDate: WD,
      type: 'forgot_in',
      proposed: { inAt: '2026-12-10T00:05:00.000Z' },
      reason: 'quên chấm vào, có xác nhận miệng',
    });
    expect(rec.status).toBe(201);
    expect(rec.body.steps).toEqual(['hr_branch', 'hr_head']);
    await post('hrhead', `/requests/${rec.body.id}/approve`).then((x) => expect(x.status).toBe(403)); // chưa tới bước của trưởng phòng
    const first = await post('hr1', `/requests/${rec.body.id}/approve`);
    expect(first.body).toMatchObject({ status: 'pending', awaitingRole: 'hr_head', currentStep: 1 });
    expect(await fx.db.attendanceEvent.count({ where: { employeeId: id('e2') } })).toBe(0); // chưa sinh gì
    await post('hr1', `/requests/${rec.body.id}/approve`).then((x) => expect(x.status).toBe(403));
    expect(
      (await get('hrhead', '/requests?view=to_approve')).body.items.map((x: { id: string }) => x.id),
    ).toContain(rec.body.id);
    const done = await post('hrhead', `/requests/${rec.body.id}/approve`);
    expect(done.body.status).toBe('approved');
    expect(done.body.actions.map((x: { step: number }) => x.step)).toEqual([0, 1]);
    expect((await day('e2')).inAt).toEqual(new Date('2026-12-10T00:05:00Z'));
  });

  it('rejection needs a reason and creates no events; creator may cancel while pending', async () => {
    const r = await post('off1', '/requests', {
      employeeId: id('e2'),
      workDate: WD,
      type: 'forgot_out',
      proposed: { outAt: '2026-12-10T12:00:00.000Z' },
      reason: 'quên chấm ra ca sáng',
    });
    await post('hr1', `/requests/${r.body.id}/reject`, {}).then((x) =>
      expect(x.body.code).toBe('note_required'),
    );
    const rej = await post('hr1', `/requests/${r.body.id}/reject`, { note: 'không có bằng chứng' });
    expect(rej.body.status).toBe('rejected');
    expect((await day('e2')).outAt).toBeNull();
    const again = await post('off1', '/requests', {
      employeeId: id('e2'),
      workDate: WD,
      type: 'forgot_out',
      proposed: { outAt: '2026-12-10T12:00:00.000Z' },
      reason: 'gửi lại kèm ảnh',
    });
    await post('hr1', `/requests/${again.body.id}/cancel`).then((x) => expect(x.status).toBe(404)); // chỉ người lập hủy
    await post('off1', `/requests/${again.body.id}/cancel`).then((x) =>
      expect(x.body.status).toBe('cancelled'),
    );
  });

  it('refuses edits to a period that is already officially closed', async () => {
    const period = await fx.db.timesheetPeriod.create({
      data: {
        orgUnitId: id('cn1'),
        fromDate: new Date('2026-12-01T00:00:00Z'),
        toDate: new Date('2026-12-31T00:00:00Z'),
        status: 'closed',
      },
    });
    await fx.db.attendanceDay.updateMany({ where: { employeeId: id('e1') }, data: { periodId: period.id } });
    await forgotOut('off1', {
      workDate: WD,
      proposed: { outAt: '2026-12-10T11:30:00.000Z' },
      reason: 'sửa lại sau khi chốt kỳ',
    }).then((r) => expect([r.status, r.body.code]).toEqual([409, 'period_closed']));
  });

  it('flows are configurable by rules.write only', async () => {
    const flows = await get('hrhead', '/approval-flows');
    expect(flows.body).toHaveLength(1);
    await get('hr1', '/approval-flows').then((r) => expect(r.status).toBe(403));
    await request(app.getHttpServer())
      .put(`/approval-flows/${flows.body[0].id}`)
      .set(await auth('hrhead'))
      .send({ name: 'Chỉ trưởng phòng', steps: [] })
      .then((r) => expect(r.status).toBe(400));
    const upd = await request(app.getHttpServer())
      .put(`/approval-flows/${flows.body[0].id}`)
      .set(await auth('hrhead'))
      .send({ name: 'Chỉ trưởng phòng', steps: [{ role: 'hr_head' }] });
    expect(upd.status).toBe(200);
    const r = await post('off1', '/requests', {
      employeeId: id('e2'),
      workDate: WD,
      type: 'forgot_out',
      proposed: { outAt: '2026-12-10T12:00:00.000Z' },
      reason: 'luồng một cấp mới',
    });
    expect(r.body.steps).toEqual(['hr_head']);
  });
});
