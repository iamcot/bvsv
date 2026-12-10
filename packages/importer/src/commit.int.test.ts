import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@bvsv/db';
import { makeEmployeeFile } from '../scripts/make-fixtures.js';
import { commitEmployees } from './commit.js';
import { parseEmployees } from './employees.js';
import { readWorkbook } from './sheet.js';
import { parseSystems } from './systems.js';

// Cần DATABASE_URL trỏ tới DB đã migrate và seed. Bỏ qua khi không có.
const prisma = process.env.DATABASE_URL ? createPrismaClient() : undefined;

describe.skipIf(!prisma)('commitEmployees (DB)', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'bvsv-int-')), 'e.xlsx');
  const key = randomBytes(32);
  beforeAll(async () => {
    await makeEmployeeFile(file);
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it(
    'is idempotent, encrypts CCCD, assigns customers and creates locked officers',
    { timeout: 60_000 },
    async () => {
      const sheets = await readWorkbook(file);
      const { rows } = parseEmployees(sheets);
      const opts = {
        key,
        systems: parseSystems(sheets).rows,
        branchMap: { cn1: { name: 'Chi nhánh thử 1' } },
      };
      await commitEmployees(prisma!, rows, opts);
      const again = await commitEmployees(prisma!, rows, opts);
      expect(again.persons.created).toBe(0);
      expect(again.employees.created).toBe(0);
      expect(again.officers.created).toBe(0);
      const p = await prisma!.person.findFirst({ where: { fullName: rows[0]!.fullName } });
      expect(p!.cccdEnc).not.toContain(rows[0]!.cccd);
      const site = await prisma!.site.findFirst({
        where: { groupName: 'Chi nhánh A' },
        include: { customer: true },
      });
      expect(site!.customer.name).toBe('Ngân hàng Giả');
      const u = await prisma!.user.findUnique({ where: { username: 'can-bo-mot-cn1' } });
      expect(u!.status).toBe('locked');
    },
  );
});
