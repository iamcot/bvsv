import { readFileSync } from 'node:fs';
import { createPrismaClient } from '@bvsv/db';
import { commitLegacy, decodeScript, planFromScript } from './index.js';
import { runImport, type ImportKind } from './run.js';

const USAGE = `Dùng: pnpm --filter @bvsv/importer import <employees|customers> <file.xlsx> [--commit] [--region MN] [--mapping mapping.json]
Mặc định chỉ kiểm tra và in báo cáo (không ghi DB). Thêm --commit để ghi.
--mapping: JSON { "branches": { "cn9": { "name": "...", "regionCode": "MN" } } } đặt tên/miền cho chi nhánh Sao Vàng; "customerBranches": { "Vietinbank": ["Tiền Giang"] } gán chi nhánh của khách vào khách hàng.
Log chỉ in số dòng và loại lỗi, không in dữ liệu cá nhân. File thật để ngoài git (thư mục private-data/).`;

const LEGACY_USAGE = `Dùng: pnpm --filter @bvsv/importer import legacy-contracts <script.sql> [--commit] [--unit CN8] [--unit-name "Chi nhánh 8-9"] [--region MN]
Chuyển hợp đồng từ DB cũ (script SQL Server, UTF-16) sang BVSV. Mặc định chỉ lập kế hoạch và in số liệu, không ghi DB.`;

async function legacy(file: string | undefined, flags: string[]): Promise<void> {
  if (!file) {
    console.log(LEGACY_USAGE);
    process.exit(1);
  }
  const arg = (name: string) => {
    const i = flags.indexOf(name);
    return i >= 0 ? flags[i + 1] : undefined;
  };
  const opts = { unitCode: arg('--unit'), unitName: arg('--unit-name'), regionCode: arg('--region') };
  const plan = planFromScript(decodeScript(readFileSync(file)), opts);
  const lines = plan.contracts.reduce((n, c) => n + c.lines.length, 0);
  console.log(
    `Kế hoạch: ${plan.serviceTypes.length} loại dịch vụ, ${plan.customers.length} khách, ${plan.branches.length} chi nhánh khách, ` +
      `${plan.sites.length} mục tiêu, ${plan.contracts.length} hợp đồng (${lines} dòng, ${plan.contracts.reduce((n, c) => n + c.amendments.length, 0)} phụ lục).`,
  );
  for (const s of plan.skipped) console.log(`  bỏ qua ${s.count} x ${s.what}`);
  if (plan.paymentMismatch.length)
    console.log(
      `  ${plan.paymentMismatch.length} hợp đồng có tháng lệch lịch thanh toán cũ: ` +
        plan.paymentMismatch.map((m) => `${m.number} (${m.months}/${m.of})`).join(', '),
    );
  if (!flags.includes('--commit')) return void console.log('Chưa ghi gì vào DB (thêm --commit để ghi).');
  const prisma = createPrismaClient();
  try {
    console.log('Đã ghi:', JSON.stringify(await commitLegacy(prisma, plan, opts)));
  } finally {
    await prisma.$disconnect();
  }
}

async function main(): Promise<void> {
  const [kind, file, ...flags] = process.argv.slice(2);
  if (kind === 'legacy-contracts') return legacy(file, flags);
  if ((kind !== 'employees' && kind !== 'customers') || !file) {
    console.log(USAGE);
    process.exit(1);
  }
  const arg = (name: string) => {
    const i = flags.indexOf(name);
    return i >= 0 ? flags[i + 1] : undefined;
  };
  const mappingFile = arg('--mapping');
  const mapping = mappingFile
    ? (JSON.parse(readFileSync(mappingFile, 'utf8')) as {
        branches?: Record<string, { name?: string; regionCode?: string }>;
        customerBranches?: Record<string, string[]>;
      })
    : {};
  const commit = flags.includes('--commit');
  const r = await runImport({
    kind: kind as ImportKind,
    file,
    commit,
    regionCode: arg('--region'),
    branchMap: mapping.branches,
    customerBranches: mapping.customerBranches,
  });
  console.log(`Đọc được ${r.validRows} dòng hợp lệ; ${r.errors} lỗi, ${r.warnings} cảnh báo.`);
  for (const [msg, n] of Object.entries(r.byMessage)) console.log(`  ${n} x ${msg}`);
  for (const i of r.issues.slice(0, 200))
    console.log(`  dòng ${i.row} [${i.column ?? '-'}] ${i.severity}: ${i.message}`);
  if (!commit) console.log('Chưa ghi gì vào DB (thêm --commit để ghi).');
  else console.log('Đã ghi:', JSON.stringify(r.written));
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
