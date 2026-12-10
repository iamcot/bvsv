import { lockDueDays } from '@bvsv/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closePrisma } from './prisma/prisma.js';
import { hasDb, seedFixture, type Fixture } from './test-support/db-fixture.js';

describe.skipIf(!hasDb)('automatic day lock (real DB)', () => {
  let fx: Fixture;
  const id = (k: string) => fx.ids[k] as string;
  beforeAll(async () => {
    fx = await seedFixture();
    const shift = await fx.db.shiftTemplate.create({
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
    const wd = new Date('2026-12-10T00:00:00Z');
    for (const e of ['e1', 'e2', 'e3']) {
      fx.ids[`r_${e}`] = (
        await fx.db.rosterEntry.create({
          data: { employeeId: id(e), siteId: id('s1'), shiftTemplateId: shift.id, workDate: wd },
        })
      ).id;
    }
    const ev = (emp: string, kind: 'in' | 'out', at: string) =>
      fx.db.attendanceEvent.create({
        data: {
          employeeId: id(emp),
          siteId: id('s1'),
          rosterEntryId: id(`r_${emp}`),
          kind,
          method: 'manual',
          serverAt: new Date(at),
          actorUserId: id('u_off1'),
          idempotencyKey: `k-${emp}-${kind}-xxxxxxxx`,
        },
      });
    await ev('e1', 'in', '2026-12-10T00:00:00Z');
    await ev('e1', 'out', '2026-12-10T12:00:00Z');
    await ev('e2', 'in', '2026-12-10T00:00:00Z'); // quên chấm ra
  });
  afterAll(async () => {
    await closePrisma();
    await fx?.db.$disconnect();
  });

  it('does nothing before the lock time', async () => {
    expect(await lockDueDays(fx.db, new Date('2026-12-10T13:59:00Z'))).toBe(0); // 20:59 VN < 21:00
    expect(await fx.db.attendanceDay.count()).toBe(0);
  });

  it('locks every due shift: full day, missing check-out, and absent (no punches)', async () => {
    expect(await lockDueDays(fx.db, new Date('2026-12-10T14:01:00Z'))).toBe(3);
    const days = Object.fromEntries((await fx.db.attendanceDay.findMany()).map((d) => [d.employeeId, d]));
    expect(days[id('e1')]).toMatchObject({ status: 'ok' });
    expect(Number(days[id('e1')]?.workUnits)).toBe(1.5);
    expect(days[id('e2')]?.status).toBe('missing_out');
    expect(Number(days[id('e2')]?.workUnits)).toBe(0);
    expect(days[id('e3')]?.status).toBe('absent');
    for (const d of Object.values(days)) expect(d.lockedAt).not.toBeNull();
  });

  it('is idempotent and never re-locks or recomputes a locked day', async () => {
    const before = (await fx.db.attendanceDay.findFirstOrThrow({ where: { employeeId: id('e1') } })).lockedAt;
    expect(await lockDueDays(fx.db, new Date('2026-12-10T15:00:00Z'))).toBe(0);
    expect(
      (await fx.db.attendanceDay.findFirstOrThrow({ where: { employeeId: id('e1') } })).lockedAt,
    ).toEqual(before);
  });
});
