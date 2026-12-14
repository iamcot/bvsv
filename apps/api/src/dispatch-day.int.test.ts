import { lockDueDays } from '@bvsv/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closePrisma } from './prisma/prisma.js';
import { hasDb, seedFixture, type Fixture } from './test-support/db-fixture.js';

describe.skipIf(!hasDb)('dispatched staff are credited by shift (real DB)', () => {
  let fx: Fixture;
  const id = (k: string) => fx.ids[k] as string;
  beforeAll(async () => {
    fx = await seedFixture();
    const shift = await fx.db.shiftTemplate.create({
      data: {
        code: 'DD12',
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
    const wd = new Date('2026-12-10T00:00:00Z');
    // e1: điều động, chấm muộn và về sớm; e2: điều động có báo nghỉ; e3: người phân ca chấm muộn như thường.
    const mk = (emp: string, source: 'dispatch' | 'plan', absence?: 'leave') =>
      fx.db.rosterEntry.create({
        data: {
          employeeId: id(emp),
          siteId: id('s1'),
          shiftTemplateId: shift.id,
          workDate: wd,
          source,
          absence,
        },
      });
    const r1 = await mk('e1', 'dispatch');
    await mk('e2', 'dispatch', 'leave');
    const r3 = await mk('e3', 'plan');
    await mk('e4', 'dispatch'); // điều động nhưng không chấm công
    const ev = (emp: string, entry: string, kind: 'in' | 'out', at: string) =>
      fx.db.attendanceEvent.create({
        data: {
          employeeId: id(emp),
          siteId: id('s1'),
          rosterEntryId: entry,
          kind,
          method: 'manual',
          serverAt: new Date(at),
          actorUserId: id('u_off1'),
          idempotencyKey: `k-${emp}-${kind}-dispatchday`,
        },
      });
    await ev('e1', r1.id, 'in', '2026-12-10T03:00:00Z'); // 10:00 VN
    await ev('e1', r1.id, 'out', '2026-12-10T08:00:00Z'); // 15:00 VN
    await ev('e3', r3.id, 'in', '2026-12-10T03:00:00Z');
    await ev('e3', r3.id, 'out', '2026-12-10T08:00:00Z');
  });
  afterAll(async () => {
    await closePrisma();
    await fx?.db.$disconnect();
  });

  it('credits a dispatched person the full shift, not the punch times; others keep real times', async () => {
    await lockDueDays(fx.db, new Date('2026-12-10T14:01:00Z'));
    const day = async (e: string) => fx.db.attendanceDay.findFirstOrThrow({ where: { employeeId: id(e) } });
    const d1 = await day('e1');
    expect(d1).toMatchObject({ status: 'ok', workedMinutes: 720, lateMinutes: 0, earlyMinutes: 0 });
    expect(Number(d1.workUnits)).toBe(1.5);
    expect((await day('e2')).status).toBe('leave');
    // Điều động mà không bấm chấm công thì không được tính công.
    const d4 = await day('e4');
    expect(d4.status).toBe('absent');
    expect(Number(d4.workUnits)).toBe(0);
    const d3 = await day('e3');
    expect(d3.status).toBe('late');
    expect(d3.workedMinutes).toBe(300);
  });
});
