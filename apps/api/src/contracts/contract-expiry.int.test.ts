import { scanContractExpiry } from '@bvsv/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closePrisma } from '../prisma/prisma.js';
import { hasDb, seedFixture, type Fixture } from '../test-support/db-fixture.js';

const DAY = 86_400_000;
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);

describe.skipIf(!hasDb)('contract expiry alerts (real DB)', () => {
  let fx: Fixture;
  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    fx = await seedFixture();
  }, 60_000);
  afterAll(async () => {
    await closePrisma();
    await fx?.db.$disconnect();
  });

  it('sends each milestone once per end date, to the owner and branch admin', async () => {
    const now = new Date('2026-12-12T03:00:00Z'); // 10:00 giờ VN
    const end = ymd(Date.parse('2026-12-12T00:00:00Z') + 60 * DAY);
    const c = await fx.db.contract.create({
      data: {
        number: 'HD-EXP',
        customerId: fx.ids.acb as string,
        orgUnitId: fx.ids.cn1 as string,
        ownerUserId: fx.ids.u_off1 as string,
        status: 'active',
        startDate: new Date('2026-01-01T00:00:00Z'),
        endDate: new Date(`${end}T00:00:00Z`),
      },
    });
    const inbox = (userId: string) =>
      fx.db.notification.count({
        where: { userId, payload: { path: '$.kind', equals: 'contract_expiring' } },
      });

    expect((await scanContractExpiry(fx.db, now)).sent).toBe(1); // còn 60 ngày: mốc 60
    expect(await inbox(fx.ids.u_off1 as string)).toBe(1);
    expect(await inbox(fx.ids.u_hr1 as string)).toBe(1);
    expect(await inbox(fx.ids.u_sc4 as string)).toBe(0);
    expect((await scanContractExpiry(fx.db, now)).sent).toBe(0); // chạy lại không báo trùng

    const later = new Date(now.getTime() + 31 * DAY); // còn 29 ngày: mốc 30
    expect((await scanContractExpiry(fx.db, later)).sent).toBe(1);
    expect(await fx.db.contractExpiryNotice.count({ where: { contractId: c.id } })).toBe(2);

    // gia hạn (đổi ngày hết hạn): mốc được báo lại
    await fx.db.contract.update({
      where: { id: c.id },
      data: { endDate: new Date(`${ymd(Date.parse(end) + 400 * DAY)}T00:00:00Z`) },
    });
    expect((await scanContractExpiry(fx.db, later)).sent).toBe(0); // còn xa, chưa tới mốc
    const farLater = new Date(Date.parse(end) + 400 * DAY - 85 * DAY);
    expect((await scanContractExpiry(fx.db, farLater)).sent).toBe(1); // mốc 90 của ngày mới
  });

  it('ignores drafts, expired and far contracts', async () => {
    const now = new Date('2026-12-12T03:00:00Z');
    for (const [number, status, end] of [
      ['HD-D', 'draft', '2027-01-10'],
      ['HD-X', 'active', '2026-12-01'],
      ['HD-F', 'active', '2027-12-12'],
    ] as const)
      await fx.db.contract.create({
        data: {
          number,
          customerId: fx.ids.acb as string,
          orgUnitId: fx.ids.cn1 as string,
          status,
          startDate: new Date('2026-01-01T00:00:00Z'),
          endDate: new Date(`${end}T00:00:00Z`),
        },
      });
    expect((await scanContractExpiry(fx.db, now)).sent).toBe(0);
  });
});
