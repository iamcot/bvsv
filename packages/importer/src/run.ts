import { createPrismaClient, loadEncryptionKey } from '@bvsv/db';
import { commitCustomers, commitEmployees } from './commit.js';
import { parseCustomers } from './customers.js';
import { parseEmployees } from './employees.js';
import { parseNvbv } from './nvbv.js';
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

/** Đọc, kiểm tra và (nếu commit) ghi DB. Dùng chung cho CLI và màn hình nhập Excel trên web. */
export async function runImport(opts: RunOptions): Promise<RunReport> {
  const sheets = await readWorkbook(opts.file);
  const parsed =
    opts.kind === 'employees'
      ? parseEmployees(sheets)
      : opts.kind === 'nvbv'
        ? parseNvbv(sheets)
        : parseCustomers(sheets);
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
          })
        : await commitCustomers(prisma, parsed.rows as never, { regionCode: opts.regionCode });
    report.committed = true;
  } finally {
    await prisma.$disconnect();
  }
  return report;
}
