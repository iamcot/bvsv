import { createPrismaClient, loadEncryptionKey } from '@bvsv/db';
import { commitCustomers, commitEmployees } from './commit.js';
import { parseCustomers } from './customers.js';
import { parseEmployees } from './employees.js';
import { matchCustomer } from './nvbv-match.js';
import { parseNvbv } from './nvbv.js';
import type { EmployeeRow } from './employees.js';
import { summarize, type Issue } from './report.js';
import { readWorkbook } from './sheet.js';
import { parseSystems } from './systems.js';

export type ImportKind = 'employees' | 'nvbv' | 'customers';

export interface RunOptions {
  kind: ImportKind;
  file: string;
  commit?: boolean;
  regionCode?: string;
  branchMap?: Record<string, { name?: string; regionCode?: string }>;
  customerBranches?: Record<string, string[]>;
}

export interface RunReport {
  kind: ImportKind;
  validRows: number;
  errors: number;
  warnings: number;
  byMessage: Record<string, number>;
  /** Chỉ số dòng, cột và loại lỗi; không chứa giá trị cá nhân. */
  issues: Issue[];
  committed: boolean;
  written?: unknown;
}

/** Mẫu nvbv: đối chiếu Khu vực với khách hàng đang có (chỉ đọc DB; không kết nối được thì bỏ qua bước này). */
async function checkNvbvAreas(rows: EmployeeRow[], issues: Issue[]): Promise<void> {
  const prisma = createPrismaClient();
  try {
    const customers = await prisma.customer.findMany({
      select: { id: true, code: true, name: true, shortName: true },
    });
    const done = new Set<string>();
    for (const r of rows) {
      if (!r.groupName || done.has(r.groupName)) continue;
      done.add(r.groupName);
      const m = matchCustomer(r.groupName, customers);
      if (!m.customer)
        issues.push({
          sheet: 'NVBV',
          row: r.row,
          column: 'Khu vực',
          severity: 'warning',
          message: `${m.error ?? 'không khớp khách hàng'}: các dòng thuộc khu vực "${r.groupName}" vẫn tạo hồ sơ nhưng không gắn mục tiêu`,
        });
    }
  } catch {
    issues.push({
      sheet: 'NVBV',
      row: 0,
      column: 'Khu vực',
      severity: 'warning',
      message: 'chưa đối chiếu được Khu vực với khách hàng (không kết nối được cơ sở dữ liệu)',
    });
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

/** Đọc, kiểm tra và (nếu commit) ghi DB. Dùng chung cho CLI và màn hình nhập Excel trên web. */
export async function runImport(opts: RunOptions): Promise<RunReport> {
  const sheets = await readWorkbook(opts.file);
  const nv = opts.kind === 'nvbv' ? parseNvbv(sheets) : undefined;
  const parsed = nv ?? (opts.kind === 'employees' ? parseEmployees(sheets) : parseCustomers(sheets));
  if (nv) await checkNvbvAreas(nv.rows, nv.issues);
  const sum = summarize(parsed.issues);
  const report: RunReport = {
    kind: opts.kind,
    validRows: parsed.rows.length,
    errors: sum.errors,
    warnings: sum.warnings,
    byMessage: sum.byMessage,
    issues: parsed.issues.slice(0, 500),
    committed: false,
  };
  if (!opts.commit) return report;
  const prisma = createPrismaClient();
  try {
    report.written =
      opts.kind === 'employees' || opts.kind === 'nvbv'
        ? await commitEmployees(prisma, parsed.rows as never, {
            regionCode: opts.regionCode,
            key: loadEncryptionKey(),
            systems: parseSystems(sheets).rows,
            branchMap: opts.branchMap,
            customerBranches: opts.customerBranches,
            ...(nv ? { existingCustomersOnly: true, officerProfiles: nv.officerRows } : {}),
          })
        : await commitCustomers(prisma, parsed.rows as never, { regionCode: opts.regionCode });
    report.committed = true;
  } finally {
    await prisma.$disconnect();
  }
  return report;
}
