import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@bvsv/db';
import { splitCustomers } from './split-customers.js';

// Cần DATABASE_URL trỏ tới DB đã migrate. Bỏ qua khi không có.
const prisma = process.env.DATABASE_URL ? createPrismaClient() : undefined;

describe.skipIf(!prisma)('splitCustomers (DB)', () => {
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it(
    'dry run writes nothing; commit splits into customers, moves sites/contracts, is idempotent',
    { timeout: 60_000 },
    async () => {
      const p = prisma!;
      const unit =
        (await p.orgUnit.findFirst()) ??
        (await p.orgUnit.create({ data: { code: 'SPL', name: 'SPL', kind: 'branch' } }));
      const vtb = await p.customer.create({ data: { code: 'VTBT', name: 'VietinBank test' } });
      const mkBranch = (code: string, name: string, tax: string | null) =>
        p.customerBranch.create({
          data: { customerId: vtb.id, code, name, contact: tax ? { taxCode: tax } : undefined },
        });
      const bTg = await mkBranch(
        'T1',
        'NGÂN HÀNG THƯƠNG MẠI CỔ PHẦN CÔNG THƯƠNG VIỆT NAM - CHI NHÁNH TIỀN GIANG',
        '0100111948-937',
      );
      const bNoTax = await mkBranch(
        'T2',
        'NGÂN HÀNG THƯƠNG MẠI CỔ PHẦN CÔNG THƯƠNG VIỆT NAM - CHI NHÁNH CÀ MAU',
        null,
      );
      await mkBranch(
        'T3',
        'NGÂN HÀNG THƯƠNG MẠI CỔ PHẦN CÔNG THƯƠNG VIỆT NAM - CHI NHÁNH TRỐNG',
        '0100111948-938',
      );
      const site = (code: string, branchId: string | null, groupName?: string) =>
        p.site.create({
          data: {
            code,
            name: `ATM ${code}`,
            groupName,
            customerId: vtb.id,
            orgUnitId: unit.id,
            customerBranchId: branchId,
          },
        });
      const s1 = await site('SPL-1', bTg.id);
      const s2 = await site('SPL-2', bNoTax.id);
      const loose = await site('SPL-3', null, 'Tiền Giang');
      const lost = await site('SPL-4', null, 'Không rõ');
      const st = await p.serviceType.create({ data: { code: 'SPL24', name: 'Split 24', hoursPerDay: 24 } });
      const ct = await p.contract.create({
        data: {
          number: 'SPL-HD-1',
          customerId: vtb.id,
          customerBranchId: bTg.id,
          orgUnitId: unit.id,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2026-12-31'),
          lines: {
            create: [
              {
                siteId: s1.id,
                positionName: 'BV',
                serviceTypeId: st.id,
                quantity: 1,
                unitPrice: 1,
                fromDate: new Date('2026-01-01'),
              },
            ],
          },
        },
      });

      const dry = await splitCustomers(p, { vtbCode: 'VTBT', dryRun: true });
      expect(dry.plan.customers).toHaveLength(2);
      expect(dry.plan.skipped).toHaveLength(1);
      expect(await p.customer.count({ where: { code: '0100111948-937' } })).toBe(0);
      expect((await p.site.findUniqueOrThrow({ where: { id: s1.id } })).customerId).toBe(vtb.id);

      const r = await splitCustomers(p, { vtbCode: 'VTBT', dryRun: false });
      expect(r.backup).toBeTruthy();
      const tg = await p.customer.findUniqueOrThrow({
        where: { code: '0100111948-937' },
        include: { group: true },
      });
      expect(tg.group?.name).toBe('VietinBank');
      expect(tg.taxCode).toBe('0100111948-937');
      expect((await p.site.findUniqueOrThrow({ where: { id: s1.id } })).customerId).toBe(tg.id);
      expect((await p.site.findUniqueOrThrow({ where: { id: loose.id } })).customerBranchId).toBe(bTg.id);
      expect((await p.contract.findUniqueOrThrow({ where: { id: ct.id } })).customerId).toBe(tg.id);
      const cm = await p.customer.findFirstOrThrow({ where: { name: { contains: 'CÀ MAU' } } });
      expect(cm.taxCode).toBeNull();
      expect(cm.code).toBe('T2');
      const bin = await p.customer.findUniqueOrThrow({ where: { code: 'CHUA-PHAN-LOAI' } });
      expect((await p.site.findUniqueOrThrow({ where: { id: lost.id } })).customerId).toBe(bin.id);
      expect((await p.site.findUniqueOrThrow({ where: { id: s2.id } })).customerId).toBe(cm.id);

      const again = await splitCustomers(p, { vtbCode: 'VTBT', dryRun: true });
      expect(again.plan.customers.every((c) => c.action !== 'create')).toBe(true);
      for (const t of ['customers', 'customer_branches', 'sites', 'contracts'])
        await p.$executeRawUnsafe(`DROP TABLE IF EXISTS \`bak_${r.backup}_${t}\``);
    },
  );
});
