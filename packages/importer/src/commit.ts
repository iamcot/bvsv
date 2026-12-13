import { randomBytes } from 'node:crypto';
import { encryptField, hashIdentifier, type PrismaClient } from '@bvsv/db';
import { splitOfficer, siteCode, type EmployeeRow } from './employees.js';
import type { CustomerRow } from './customers.js';
import { fold, slug } from './normalize.js';
import { matchCustomer, nvbvSiteKey } from './nvbv-match.js';
import { systemByBranch, type SystemRow } from './systems.js';

export interface CommitOptions {
  /** Mã đơn vị miền chứa các chi nhánh Sao Vàng (CN1, CN2...). Mặc định MN. */
  regionCode?: string;
  key: Buffer;
  /** Sheet "Tổng hợp": gán khách hàng (hệ thống) cho từng chi nhánh của khách. */
  systems?: SystemRow[];
  /** Cấu hình tên/miền cho chi nhánh Sao Vàng theo mã trong file (vd. "cn9"). Chưa biết thì để trống. */
  branchMap?: Record<string, { name?: string; regionCode?: string }>;
  /**
   * Khách hàng tạo trước, rồi gán chi nhánh của khách vào: { "Vietinbank": ["Tiền Giang", "Bến Tre"] }.
   * Ưu tiên hơn sheet "Tổng hợp". Chi nhánh không có trong cả hai thì vào khách CHUA-PHAN-LOAI.
   */
  customerBranches?: Record<string, string[]>;
  /**
   * Mẫu nvbv: "Khu vực" là khách hàng đã có (không tạo mới), "Mục tiêu" là mục tiêu của khách đó.
   * Dòng không khớp khách nào vẫn tạo hồ sơ nhân viên nhưng không gắn mục tiêu.
   */
  existingCustomersOnly?: boolean;
  /** Hồ sơ cán bộ nghiệp vụ (sheet CBNV): tạo hồ sơ nhân sự rồi gắn vào tài khoản cán bộ cùng tên. */
  officerProfiles?: EmployeeRow[];
}

export interface CommitResult {
  branches: number;
  customers: number;
  sites: number;
  persons: { created: number; updated: number };
  employees: { created: number; existing: number };
  officers: { created: number; sitesLinked: number; profiles?: number; linked?: number };
  /** Khu vực (khách hàng) trong file không khớp khách nào: dòng của họ không gắn mục tiêu. */
  unmatchedAreas?: string[];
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
    officers: { created: 0, sitesLinked: 0 },
  };
  const systemOf = systemByBranch(opts.systems ?? []);
  for (const [customerName, branches] of Object.entries(opts.customerBranches ?? {}))
    for (const b of branches) systemOf.set(fold(b), customerName);
  const officerSites = new Map<string, Set<string>>();

  const branchIds = new Map<string, string>();
  const branchFor = async (code?: string): Promise<string> => {
    if (!code) return region.id;
    const cached = branchIds.get(code);
    if (cached) return cached;
    const existing = await prisma.orgUnit.findUnique({ where: { code: code.toUpperCase() } });
    const cfg = opts.branchMap?.[code.toLowerCase()];
    const parent = cfg?.regionCode
      ? await prisma.orgUnit.findUnique({ where: { code: cfg.regionCode } })
      : region;
    if (!parent) throw new Error(`Không có đơn vị miền ${cfg?.regionCode} (trong branchMap)`);
    const unit =
      existing ??
      (await prisma.orgUnit.create({
        data: {
          code: code.toUpperCase(),
          name: cfg?.name ?? `Chi nhánh ${code.toUpperCase()}`,
          kind: 'branch',
          parentId: parent.id,
        },
      }));
    if (!existing) result.branches++;
    branchIds.set(code, unit.id);
    return unit.id;
  };

  const customerIds = new Map<string, string>();
  const customerFor = async (groupName?: string): Promise<string> => {
    const system = groupName ? systemOf.get(fold(groupName)) : undefined;
    const code = system ? `he-thong-${slug(system, 20)}` : 'CHUA-PHAN-LOAI';
    const cached = customerIds.get(code);
    if (cached) return cached;
    // Mã khách có thể đã được người quản lý đổi: không thấy theo mã thì tìm lại theo tên.
    const name = system ?? 'Chưa phân loại (nhập từ Excel)';
    const found =
      (await prisma.customer.findUnique({ where: { code } })) ??
      (await prisma.customer.findFirst({ where: { name } }));
    const c =
      found ??
      (await prisma.customer.create({
        data: { code, name },
      }));
    if (!found) result.customers++;
    customerIds.set(code, c.id);
    return c.id;
  };
  const siteIds = new Map<string, string>();

  const certTypes = new Map(
    (await prisma.certificateType.findMany({ select: { id: true, code: true } })).map((t) => [t.code, t.id]),
  );
  const nvbvCustomers = opts.existingCustomersOnly
    ? await prisma.customer.findMany({ select: { id: true, code: true, name: true, shortName: true } })
    : [];
  const unmatchedAreas = new Set<string>();
  const nvbvSiteIds = new Map<string, string>();
  /** Mẫu nvbv: khách đã có (không tạo), mục tiêu tìm theo tên trong khách đó, chưa có thì tạo. */
  const nvbvSiteFor = async (r: EmployeeRow, orgUnitId: string): Promise<string | undefined> => {
    if (!r.groupName) return undefined;
    const m = matchCustomer(r.groupName, nvbvCustomers);
    if (!m.customer) {
      unmatchedAreas.add(r.groupName);
      return undefined;
    }
    if (!r.siteName) return undefined;
    const key = `${m.customer.id}|${nvbvSiteKey(r.siteName)}`;
    const cached = nvbvSiteIds.get(key);
    if (cached) return cached;
    const sites = await prisma.site.findMany({
      where: { customerId: m.customer.id },
      select: { id: true, name: true },
    });
    let id = sites.find((x) => nvbvSiteKey(x.name) === nvbvSiteKey(r.siteName ?? ''))?.id;
    if (!id) {
      let code = `${slug(m.customer.code, 12) || 'kh'}-${slug(r.siteName, 16) || 'chung'}`.slice(0, 30);
      if (await prisma.site.findUnique({ where: { code } }))
        code = `${code.slice(0, 26)}-${randomBytes(2).toString('hex')}`;
      const created = await prisma.site.create({
        data: {
          code,
          name: (nvbvSiteKey(r.siteName) === 'tru so' ? 'Trụ sở chi nhánh' : r.siteName).slice(0, 191),
          customerId: m.customer.id,
          orgUnitId,
        },
      });
      id = created.id;
      result.sites++;
    }
    nvbvSiteIds.set(key, id);
    return id;
  };

  const saveRow = async (r: EmployeeRow): Promise<string | undefined> => {
    const branchCode = r.officer ? splitOfficer(r.officer).branch : undefined;
    const orgUnitId = await branchFor(branchCode);

    let siteId: string | undefined;
    if (opts.existingCustomersOnly) {
      siteId = await nvbvSiteFor(r, orgUnitId);
      if (r.officer && siteId) {
        const set = officerSites.get(r.officer) ?? new Set<string>();
        set.add(siteId);
        officerSites.set(r.officer, set);
      }
    } else if (r.groupName || r.siteName) {
      const code = siteCode(r.groupName, r.siteName);
      siteId = siteIds.get(code);
      if (!siteId) {
        const siteName = [r.siteName, r.groupName].filter(Boolean).join(' - ').slice(0, 191);
        // Mã mục tiêu có thể đã được người quản lý đổi: không thấy theo mã thì tìm lại theo tên + nhóm.
        const found =
          (await prisma.site.findUnique({ where: { code } })) ??
          (await prisma.site.findFirst({
            where: { name: siteName, groupName: r.groupName?.slice(0, 191) ?? null },
          }));
        const customerId = await customerFor(r.groupName);
        // Chạy lại sau khi có sheet "Tổng hợp": sửa khách hàng cho mục tiêu đã tạo trước đó.
        const site = found
          ? found.customerId === customerId
            ? found
            : await prisma.site.update({ where: { id: found.id }, data: { customerId } })
          : null;
        const created =
          site ??
          (await prisma.site.create({
            data: {
              code,
              name: siteName,
              groupName: r.groupName?.slice(0, 191),
              customerId,
              orgUnitId,
            },
          }));
        if (!found) result.sites++;
        siteId = created.id;
        siteIds.set(code, siteId);
      }
      if (r.officer && siteId) {
        const set = officerSites.get(r.officer) ?? new Set<string>();
        set.add(siteId);
        officerSites.set(r.officer, set);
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
      ...(r.education ? { education: r.education } : {}),
      permanentAddressEnc: r.address ? encryptField(r.address, opts.key) : null,
    };
    const existingPerson = await prisma.person.findUnique({ where: { cccdHash } });
    // Cập nhật chỉ ghi trường file có giá trị: không xóa dữ liệu đã nhập từ nguồn khác.
    const defined = Object.fromEntries(Object.entries(personData).filter(([, v]) => v !== null));
    const person = existingPerson
      ? await prisma.person.update({ where: { id: existingPerson.id }, data: defined })
      : await prisma.person.create({ data: { ...personData, cccdHash } });
    if (existingPerson) result.persons.updated++;
    else result.persons.created++;

    const existingEmp = await prisma.employee.findFirst({ where: { personId: person.id } });
    if (existingEmp) {
      result.employees.existing++;
      return existingEmp.id;
    }
    const start = toDate(r.startDate) ?? new Date();
    const emp = await prisma.employee.create({
      data: {
        personId: person.id,
        code: `NV${cccdHash.slice(0, 10).toUpperCase()}`,
        orgUnitId,
        title: r.title ?? null,
        qrToken: randomBytes(24).toString('hex'),
        periods: { create: { startDate: start } },
        ...(siteId ? { assignments: { create: { siteId, fromDate: start } } } : {}),
      },
    });
    // Chứng chỉ ghi chữ từ Excel (chưa có ngày): mỗi loại một dòng, ngày hết hạn bổ sung sau ở trang chứng chỉ.
    for (const [code, note] of Object.entries(r.certificates)) {
      const typeId = certTypes.get(code);
      if (typeId)
        await prisma.employeeCertificate.create({
          data: { employeeId: emp.id, typeId, note: note.slice(0, 500) },
        });
    }
    result.employees.created++;
    return emp.id;
  };

  // Hồ sơ cán bộ nghiệp vụ (sheet CBNV) trước, để gắn vào tài khoản cán bộ sau khi tạo tài khoản.
  const profileIds = new Map<string, string>();
  for (const p of opts.officerProfiles ?? []) {
    const id = await saveRow(p);
    if (id) profileIds.set(fold(p.fullName), id);
  }
  for (const r of rows) await saveRow(r);

  await commitOfficers(prisma, officerSites, branchFor, result);
  if (opts.existingCustomersOnly) {
    result.unmatchedAreas = [...unmatchedAreas];
    result.officers.profiles = profileIds.size;
    result.officers.linked = await linkOfficerProfiles(prisma, officerSites, profileIds);
  }
  return result;
}

/** Gắn tài khoản cán bộ vào hồ sơ nhân sự cùng tên (1-1, không ghi đè liên kết đã có). */
async function linkOfficerProfiles(
  prisma: PrismaClient,
  officerSites: Map<string, Set<string>>,
  profileIds: Map<string, string>,
): Promise<number> {
  let linked = 0;
  for (const raw of officerSites.keys()) {
    const { name, branch } = splitOfficer(raw);
    const employeeId = profileIds.get(fold(name));
    if (!employeeId) continue;
    const user = await prisma.user.findUnique({ where: { username: slug(`${name}-${branch ?? ''}`, 60) } });
    if (!user || user.employeeId) continue;
    if (await prisma.user.findFirst({ where: { employeeId } })) continue;
    await prisma.user.update({ where: { id: user.id }, data: { employeeId } });
    linked++;
  }
  return linked;
}

/**
 * Tạo tài khoản cho cán bộ nghiệp vụ ở trạng thái KHÓA với mật khẩu ngẫu nhiên không ai biết:
 * quản trị viên mở khóa và đặt mật khẩu sau. Gắn vai trò field_officer ở chi nhánh và các mục tiêu phụ trách.
 */
async function commitOfficers(
  prisma: PrismaClient,
  officerSites: Map<string, Set<string>>,
  branchFor: (code?: string) => Promise<string>,
  result: CommitResult,
): Promise<void> {
  const role = await prisma.role.findUnique({ where: { code: 'field_officer' } });
  if (!role) return;
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z');
  for (const [raw, siteIds] of officerSites) {
    const { name, branch } = splitOfficer(raw);
    const username = slug(`${name}-${branch ?? ''}`, 60);
    if (!username) continue;
    let user = await prisma.user.findUnique({ where: { username } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          username,
          fullName: name,
          status: 'locked',
          passwordHash: `!${randomBytes(24).toString('hex')}`,
        },
      });
      result.officers.created++;
    }
    const orgUnitId = await branchFor(branch);
    await prisma.userRole.upsert({
      where: { userId_roleId_orgUnitId: { userId: user.id, roleId: role.id, orgUnitId } },
      create: { userId: user.id, roleId: role.id, orgUnitId },
      update: {},
    });
    for (const siteId of siteIds) {
      const has = await prisma.userSite.findFirst({ where: { userId: user.id, siteId, toDate: null } });
      if (has) continue;
      await prisma.userSite.create({ data: { userId: user.id, siteId, fromDate: today } });
      result.officers.sitesLinked++;
    }
  }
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
    const name = r.name.slice(0, 191);
    // Mã có thể đã được đổi tay: không thấy theo mã thì tìm lại theo tên.
    const existing =
      (await prisma.customer.findUnique({ where: { code } })) ??
      (await prisma.customer.findFirst({ where: { name } }));
    const customer = existing ?? (await prisma.customer.create({ data: { code, name } }));
    if (!existing) out.customers++;
    const siteCodeStr = `kh-${code}`.slice(0, 32);
    const data = { plannedPosts: r.plannedPosts ?? null, plannedGuards: r.plannedGuards ?? null };
    const site =
      (await prisma.site.findUnique({ where: { code: siteCodeStr } })) ??
      (await prisma.site.findFirst({ where: { customerId: customer.id, name } }));
    if (site) await prisma.site.update({ where: { id: site.id }, data });
    else {
      await prisma.site.create({
        data: {
          code: siteCodeStr,
          name,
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
