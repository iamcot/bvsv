import { randomBytes } from 'node:crypto';
import { encryptField, hashIdentifier, type PrismaClient } from '@bvsv/db';
import { splitOfficer, siteCode, type EmployeeRow } from './employees.js';
import type { CustomerRow } from './customers.js';
import { slug } from './normalize.js';

export interface CommitOptions {
  /** Mã đơn vị miền chứa các chi nhánh Sao Vàng (CN1, CN2...). Mặc định MN. */
  regionCode?: string;
  key: Buffer;
}

export interface CommitResult {
  branches: number;
  customers: number;
  sites: number;
  persons: { created: number; updated: number };
  employees: { created: number; existing: number };
}

const toDate = (iso?: string) => (iso ? new Date(`${iso}T00:00:00.000Z`) : undefined);

/**
 * Ghi dữ liệu đã kiểm tra vào DB. Chạy lại nhiều lần an toàn: người = theo hash CCCD, mục tiêu/khách hàng/chi nhánh = theo mã.
 * Không ghi log giá trị cá nhân.
 */
export async function commitEmployees(
  prisma: PrismaClient,
  rows: EmployeeRow[],
  opts: CommitOptions,
): Promise<CommitResult> {
  const region = await prisma.orgUnit.findUnique({ where: { code: opts.regionCode ?? 'MN' } });
  if (!region) throw new Error('Chưa có đơn vị miền (chạy pnpm db:seed trước)');
  const result: CommitResult = {
    branches: 0,
    customers: 0,
    sites: 0,
    persons: { created: 0, updated: 0 },
    employees: { created: 0, existing: 0 },
  };

  const branchIds = new Map<string, string>();
  const branchFor = async (code?: string): Promise<string> => {
    if (!code) return region.id;
    const cached = branchIds.get(code);
    if (cached) return cached;
    const existing = await prisma.orgUnit.findUnique({ where: { code: code.toUpperCase() } });
    const unit =
      existing ??
      (await prisma.orgUnit.create({
        data: {
          code: code.toUpperCase(),
          name: `Chi nhánh ${code.toUpperCase()}`,
          kind: 'branch',
          parentId: region.id,
        },
      }));
    if (!existing) result.branches++;
    branchIds.set(code, unit.id);
    return unit.id;
  };

  const customer = await prisma.customer.upsert({
    where: { code: 'CHUA-PHAN-LOAI' },
    create: { code: 'CHUA-PHAN-LOAI', name: 'Chưa phân loại (nhập từ Excel)' },
    update: {},
  });
  const siteIds = new Map<string, string>();

  for (const r of rows) {
    const branchCode = r.officer ? splitOfficer(r.officer).branch : undefined;
    const orgUnitId = await branchFor(branchCode);

    let siteId: string | undefined;
    if (r.groupName || r.siteName) {
      const code = siteCode(r.groupName, r.siteName);
      siteId = siteIds.get(code);
      if (!siteId) {
        const found = await prisma.site.findUnique({ where: { code } });
        const site =
          found ??
          (await prisma.site.create({
            data: {
              code,
              name: [r.siteName, r.groupName].filter(Boolean).join(' - ').slice(0, 191),
              groupName: r.groupName?.slice(0, 191),
              customerId: customer.id,
              orgUnitId,
            },
          }));
        if (!found) result.sites++;
        siteId = site.id;
        siteIds.set(code, siteId);
      }
    }

    const cccdHash = hashIdentifier(r.cccd, opts.key);
    const personData = {
      cccdEnc: encryptField(r.cccd, opts.key),
      cccdLast4: r.cccd.slice(-4),
      fullName: r.fullName,
      gender: r.gender ?? null,
      dob: toDate(r.dob) ?? null,
      phone: r.phone ?? null,
      cccdIssuedAt: toDate(r.cccdIssuedAt) ?? null,
      cccdIssuedPlace: r.cccdIssuedPlace ?? null,
      permanentAddressEnc: r.address ? encryptField(r.address, opts.key) : null,
    };
    const existingPerson = await prisma.person.findUnique({ where: { cccdHash } });
    const person = existingPerson
      ? await prisma.person.update({ where: { id: existingPerson.id }, data: personData })
      : await prisma.person.create({ data: { ...personData, cccdHash } });
    if (existingPerson) result.persons.updated++;
    else result.persons.created++;

    const existingEmp = await prisma.employee.findFirst({ where: { personId: person.id } });
    if (existingEmp) {
      result.employees.existing++;
      continue;
    }
    const start = toDate(r.startDate) ?? new Date();
    const emp = await prisma.employee.create({
      data: {
        personId: person.id,
        code: `NV${cccdHash.slice(0, 10).toUpperCase()}`,
        orgUnitId,
        title: r.title ?? null,
        qrToken: randomBytes(24).toString('hex'),
        certificates: Object.keys(r.certificates).length ? r.certificates : undefined,
        periods: { create: { startDate: start } },
        ...(siteId ? { assignments: { create: { siteId, fromDate: start } } } : {}),
      },
    });
    void emp;
    result.employees.created++;
  }
  return result;
}

export async function commitCustomers(
  prisma: PrismaClient,
  rows: CustomerRow[],
  opts: { regionCode?: string },
): Promise<{ customers: number; sites: number }> {
  const region = await prisma.orgUnit.findUnique({ where: { code: opts.regionCode ?? 'MN' } });
  if (!region) throw new Error('Chưa có đơn vị miền (chạy pnpm db:seed trước)');
  const out = { customers: 0, sites: 0 };
  for (const r of rows) {
    const code = slug(r.name, 28) || `kh-${r.row}`;
    const existing = await prisma.customer.findUnique({ where: { code } });
    const customer =
      existing ?? (await prisma.customer.create({ data: { code, name: r.name.slice(0, 191) } }));
    if (!existing) out.customers++;
    const siteCodeStr = `kh-${code}`.slice(0, 32);
    const data = { plannedPosts: r.plannedPosts ?? null, plannedGuards: r.plannedGuards ?? null };
    const site = await prisma.site.findUnique({ where: { code: siteCodeStr } });
    if (site) await prisma.site.update({ where: { id: site.id }, data });
    else {
      await prisma.site.create({
        data: {
          code: siteCodeStr,
          name: r.name.slice(0, 191),
          customerId: customer.id,
          orgUnitId: region.id,
          ...data,
        },
      });
      out.sites++;
    }
  }
  return out;
}
