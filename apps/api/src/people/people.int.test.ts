import { afterAll, describe, expect, it } from 'vitest';
import { closePrisma, getPrisma } from '../prisma/prisma.js';
import { CustomersService } from '../customers/customers.service.js';
import { PeopleService } from './people.service.js';

// Cần DATABASE_URL trỏ tới DB đã nhập dữ liệu mẫu (importer). Bỏ qua khi không có.
describe.skipIf(!process.env.DATABASE_URL)('PeopleService (DB)', () => {
  afterAll(closePrisma);

  it('only returns people inside the scope, without sensitive columns', async () => {
    const units = await getPrisma().orgUnit.findMany({ select: { id: true } });
    const scope = {
      userId: 'x',
      at: new Date(),
      unitIds: new Set(units.map((u) => u.id)),
      siteIds: new Set<string>(),
    };
    const all = await new PeopleService().list(scope, { page: 1, pageSize: 5 });
    expect(all.items.length).toBeLessThanOrEqual(5);
    for (const p of all.items) {
      expect(p.cccdLast4).toHaveLength(4);
      expect(JSON.stringify(p)).not.toMatch(/cccdEnc|address/i);
    }
    const office = await new PeopleService().list(scope, { division: 'office', page: 1, pageSize: 5 });
    expect(office.total).toBe(all.divisions.office);
    expect(office.items.every((p) => p.division === 'office')).toBe(true);
    expect(all.divisions.guard + all.divisions.office).toBe(all.total);
    const none = await new PeopleService().list(
      { ...scope, unitIds: new Set(), siteIds: new Set() },
      { page: 1, pageSize: 5 },
    );
    expect(none.total).toBe(0);
  });

  it('groups sites by customer and customer branch', async () => {
    const sites = await getPrisma().site.findMany({ select: { id: true } });
    const scope = {
      userId: 'x',
      at: new Date(),
      unitIds: new Set<string>(),
      siteIds: new Set(sites.map((s) => s.id)),
    };
    const list = await new CustomersService().list(scope);
    for (const c of list) for (const b of c.branches) expect(b.sites.length).toBeGreaterThan(0);
    const none = await new CustomersService().list({ ...scope, siteIds: new Set() });
    expect(none).toEqual([]);
  });
});
