import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from './client.js';

// Cần DATABASE_URL trỏ tới DB đã migrate. Bỏ qua khi không có (CI chưa dựng MySQL).
const prisma = process.env.DATABASE_URL ? createPrismaClient() : undefined;

describe.skipIf(!prisma)('attendance_events is append-only', () => {
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function insertEvent() {
    const p = prisma!;
    const suffix = Math.random().toString(36).slice(2, 10);
    const unit = await p.orgUnit.create({ data: { code: `T-${suffix}`, name: 't', kind: 'branch' } });
    const customer = await p.customer.create({ data: { code: `C-${suffix}`, name: 't' } });
    const site = await p.site.create({
      data: { code: `S-${suffix}`, name: 't', customerId: customer.id, orgUnitId: unit.id },
    });
    const person = await p.person.create({
      data: { cccdEnc: 'x', cccdHash: suffix.padEnd(64, '0'), cccdLast4: '0000', fullName: 'Test' },
    });
    const emp = await p.employee.create({
      data: { personId: person.id, code: `E-${suffix}`, orgUnitId: unit.id, qrToken: `q-${suffix}` },
    });
    const user = await p.user.create({ data: { username: `u-${suffix}`, fullName: 't', passwordHash: 'x' } });
    return p.attendanceEvent.create({
      data: {
        employeeId: emp.id,
        siteId: site.id,
        kind: 'in',
        method: 'qr',
        serverAt: new Date(),
        actorUserId: user.id,
        idempotencyKey: `k-${suffix}`,
      },
    });
  }

  it('lets you insert but rejects update and delete', async () => {
    const ev = await insertEvent();
    await expect(
      prisma!.attendanceEvent.update({ where: { id: ev.id }, data: { note: 'sửa' } }),
    ).rejects.toThrow();
    await expect(prisma!.attendanceEvent.delete({ where: { id: ev.id } })).rejects.toThrow();
  });
});
