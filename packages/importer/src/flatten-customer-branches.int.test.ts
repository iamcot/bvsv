import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@bvsv/db';
import { flattenCustomerBranches } from './flatten-customer-branches.js';

// Cần DATABASE_URL trỏ tới DB đã migrate. Bỏ qua khi không có.
const prisma = process.env.DATABASE_URL ? createPrismaClient() : undefined;

describe.skipIf(!prisma)('flattenCustomerBranches (DB)', () => {
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('moves sites and contracts of a same-name branch up to the customer, keeps other branches, is idempotent', async () => {
    const p = prisma!;
    const unit =
      (await p.orgUnit.findFirst()) ??
      (await p.orgUnit.create({ data: { code: 'FLT', name: 'FLT', kind: 'branch' } }));
    const tag = Date.now().toString(36);
    const cust = await p.customer.create({ data: { code: `FLAT${tag}`, name: `Ngân hàng Flat ${tag}` } });
    const same = await p.customerBranch.create({
      data: { customerId: cust.id, code: 'A', name: `NGÂN HÀNG FLAT ${tag}` },
    });
    const pgd = await p.customerBranch.create({
      data: { customerId: cust.id, code: 'B', name: `PGD Khác ${tag}` },
    });
    const mk = (code: string, branchId: string) =>
      p.site.create({
        data: {
          code: `${code}${tag}`,
          name: code,
          customerId: cust.id,
          customerBranchId: branchId,
          orgUnitId: unit.id,
        },
      });
    const s1 = await mk('FS1', same.id);
    const s2 = await mk('FS2', pgd.id);

    const dry = await flattenCustomerBranches(p, { dryRun: true });
    expect(dry.found.some((f) => f.branchId === same.id)).toBe(true);
    expect(await p.customerBranch.count({ where: { id: same.id } })).toBe(1);

    const r = await flattenCustomerBranches(p, { dryRun: false });
    expect(await p.customerBranch.count({ where: { id: same.id } })).toBe(0);
    expect((await p.site.findUniqueOrThrow({ where: { id: s1.id } })).customerBranchId).toBeNull();
    expect((await p.site.findUniqueOrThrow({ where: { id: s2.id } })).customerBranchId).toBe(pgd.id);
    const again = await flattenCustomerBranches(p, { dryRun: true });
    expect(again.found.some((f) => f.branchId === same.id)).toBe(false);
    for (const t of BACKUP) await p.$executeRawUnsafe(`DROP TABLE IF EXISTS \`bak_${r.backup}_flat_${t}\``);
  });
});

const BACKUP = ['customer_branches', 'sites', 'contracts'];
