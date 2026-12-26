import { randomBytes } from 'node:crypto';
import {
  DEFAULT_ROLES,
  createPrismaClient,
  encryptField,
  hashIdentifier,
  hashPassword,
  loadEncryptionKey,
  type PrismaClient,
} from '@bvsv/db';

export const PASSWORD = 'matkhau-thu-nghiem';
export const hasDb = Boolean(process.env.DATABASE_URL);

/** Từ chối chạy trên DB không phải DB thử: test xóa sạch dữ liệu. */
export function assertTestDb(): void {
  const name = new URL(process.env.DATABASE_URL ?? 'mysql://x/x').pathname;
  if (!/_test$/.test(name))
    throw new Error(`Refusing to wipe a non-test database (${name}); name must end with _test`);
}

const TABLES = [
  'payroll_lines',
  'employee_pay_profiles',
  'pay_units',
  'pay_channels',
  'payroll_runs',
  'employee_allowances',
  'employee_wages',
  'wage_rates',
  'site_costs',
  'book_unlock_requests',
  'book_lock_history',
  'access_logs',
  'audit_logs',
  'staff_face_requests',
  'staff_punches',
  'staff_workplaces',
  'attendance_events',
  'attendance_days',
  'approval_actions',
  'correction_requests',
  'approval_flows',
  'timesheet_periods',
  'alerts',
  'notifications',
  'lock_rules',
  'holidays',
  'roster_entries',
  'dispatches',
  'shift_replacements',
  'assignments',
  'employment_periods',
  'user_sites',
  'delegations',
  'settings',
  'user_roles',
  'sessions',
  'devices',
  'users',
  'face_templates',
  'employees',
  'persons',
  'acceptance_reports',
  'commendations',
  'security_incidents',
  'customer_complaints',
  'inspection_violations',
  'site_inspection_items',
  'site_inspections',
  'shift_handovers',
  'site_standards',
  'labor_contract_expiry_notices',
  'labor_contracts',
  'certificate_expiry_notices',
  'training_attendees',
  'employee_certificates',
  'training_courses',
  'certificate_types',
  'reminder_runs',
  'reminders',
  'customer_field_values',
  'contract_expiry_notices',
  'contract_lines',
  'contract_amendments',
  'contracts',
  'service_types',
  'post_requirements',
  'posts',
  'sites',
  'customer_branches',
  'customers',
  'customer_groups',
  'shift_templates',
  'org_units',
  'roles',
];

export interface Fixture {
  db: PrismaClient;
  ids: Record<string, string>;
}

/** Cây: SAOVANG → MB → CN1, CN2; MN → CN3. Khách ACB (s1,s2 ở CN1, s3 ở CN2), VCB (s4 ở CN3). */
export async function seedFixture(): Promise<Fixture> {
  assertTestDb();
  const db = createPrismaClient();
  // Cùng một kết nối cho SET + TRUNCATE (pool có nhiều kết nối). TRUNCATE không kích hoạt trigger append-only.
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS=0');
    for (const t of TABLES) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${t}\``);
    await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS=1');
  });
  const ids: Record<string, string> = {};
  process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
  const key = loadEncryptionKey();

  const roles: Record<string, string> = {};
  for (const r of DEFAULT_ROLES)
    roles[r.code] = (
      await db.role.create({ data: { code: r.code, name: r.name, permissions: [...r.permissions] } })
    ).id;

  const unit = async (k: string, kind: 'company' | 'region' | 'branch', parent?: string) =>
    (ids[k] = (
      await db.orgUnit.create({ data: { code: k, name: k, kind, parentId: parent ? ids[parent] : null } })
    ).id);
  await unit('co', 'company');
  await unit('mb', 'region', 'co');
  await unit('mn', 'region', 'co');
  await unit('cn1', 'branch', 'mb');
  await unit('cn2', 'branch', 'mb');
  await unit('cn3', 'branch', 'mn');

  ids.acb = (await db.customer.create({ data: { code: 'ACB', name: 'Ngân hàng ACB' } })).id;
  ids.vcb = (await db.customer.create({ data: { code: 'VCB', name: 'Vietcombank' } })).id;
  const site = async (k: string, customer: string, orgUnit: string, groupName?: string) =>
    (ids[k] = (
      await db.site.create({
        data: {
          code: k,
          name: `Mục tiêu ${k}`,
          customerId: ids[customer]!,
          orgUnitId: ids[orgUnit]!,
          groupName,
        },
      })
    ).id);
  await site('s1', 'acb', 'cn1', 'Chi nhánh Q1');
  await site('s2', 'acb', 'cn1', 'Chi nhánh Q3');
  await site('s3', 'acb', 'cn2', 'Chi nhánh Q1');
  await site('s4', 'vcb', 'cn3');

  const emp = async (k: string, name: string, cccd: string, orgUnit: string, assignedTo?: string) => {
    const person = await db.person.create({
      data: {
        cccdEnc: encryptField(cccd, key),
        cccdHash: hashIdentifier(cccd, key),
        cccdLast4: cccd.slice(-4),
        fullName: name,
      },
    });
    const e = await db.employee.create({
      data: {
        personId: person.id,
        code: cccd,
        orgUnitId: ids[orgUnit]!,
        qrToken: randomBytes(16).toString('hex'),
      },
    });
    ids[k] = e.id;
    await db.employmentPeriod.create({
      data: { employeeId: e.id, startDate: new Date('2025-01-01T00:00:00Z') },
    });
    if (assignedTo)
      await db.assignment.create({
        data: { employeeId: e.id, siteId: ids[assignedTo]!, fromDate: new Date('2025-01-01T00:00:00Z') },
      });
  };
  await emp('e1', 'Nguyễn Văn An', '001090000001', 'cn1', 's1');
  await emp('e2', 'Trần Thị Bình', '001090000002', 'cn1');
  await emp('e3', 'Lê Văn Cường', '001090000003', 'cn2', 's3');
  await emp('e4', 'Phạm Thị Dung', '001090000004', 'cn3', 's4');
  await emp('e5', 'Hoàng Văn Em', '001090000005', 'cn3');
  const now = Date.now();
  await db.dispatch.create({
    data: {
      employeeId: ids.e5!,
      fromSiteId: ids.s4!,
      toSiteId: ids.s1!,
      fromAt: new Date(now - 3600_000),
      toAt: new Date(now + 86400_000),
      status: 'active',
      requestedBy: 'x',
    },
  });

  const user = async (
    name: string,
    role: keyof typeof roles | string,
    orgUnit: string,
    sites: string[] = [],
  ) => {
    const u = await db.user.create({
      data: { username: name, fullName: name, passwordHash: await hashPassword(PASSWORD) },
    });
    await db.userRole.create({ data: { userId: u.id, roleId: roles[role]!, orgUnitId: ids[orgUnit]! } });
    for (const s of sites)
      await db.userSite.create({
        data: { userId: u.id, siteId: ids[s]!, fromDate: new Date('2025-01-01T00:00:00Z') },
      });
    ids[`u_${name}`] = u.id;
  };
  await user('admin', 'admin', 'co');
  await user('lead', 'leadership', 'co');
  await user('hrhead', 'hr_head', 'mb');
  await user('hr1', 'hr_branch', 'cn1');
  await user('off1', 'field_officer', 'cn1', ['s1']);
  await user('sc4', 'site_commander', 'cn3', ['s4']);
  await user('acct', 'accountant', 'co');
  return { db, ids };
}
