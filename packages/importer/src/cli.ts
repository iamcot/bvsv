import { createPrismaClient, loadEncryptionKey } from '@bvsv/db';
import { commitCustomers, commitEmployees } from './commit.js';
import { parseCustomers } from './customers.js';
import { parseEmployees } from './employees.js';
import { summarize } from './report.js';
import { readWorkbook } from './sheet.js';

const USAGE = `Dùng: pnpm --filter @bvsv/importer import <employees|customers> <file.xlsx> [--commit] [--region MN]
Mặc định chỉ kiểm tra và in báo cáo (không ghi DB). Thêm --commit để ghi.
Log chỉ in số dòng và loại lỗi, không in dữ liệu cá nhân. File thật để ngoài git (thư mục private-data/).`;

async function main(): Promise<void> {
  const [kind, file, ...flags] = process.argv.slice(2);
  if ((kind !== 'employees' && kind !== 'customers') || !file) {
    console.log(USAGE);
    process.exit(1);
  }
  const commit = flags.includes('--commit');
  const ri = flags.indexOf('--region');
  const regionCode = ri >= 0 ? flags[ri + 1] : undefined;

  const sheets = await readWorkbook(file);
  const parsed = kind === 'employees' ? parseEmployees(sheets) : parseCustomers(sheets);
  const sum = summarize(parsed.issues);
  console.log(`Đọc được ${parsed.rows.length} dòng hợp lệ; ${sum.errors} lỗi, ${sum.warnings} cảnh báo.`);
  for (const [msg, n] of Object.entries(sum.byMessage)) console.log(`  ${n} x ${msg}`);
  for (const i of parsed.issues.slice(0, 200))
    console.log(`  dòng ${i.row} [${i.column ?? '-'}] ${i.severity}: ${i.message}`);
  if (!commit) {
    console.log('Chưa ghi gì vào DB (thêm --commit để ghi).');
    return;
  }
  const prisma = createPrismaClient();
  try {
    const out =
      kind === 'employees'
        ? await commitEmployees(prisma, parsed.rows as never, { regionCode, key: loadEncryptionKey() })
        : await commitCustomers(prisma, parsed.rows as never, { regionCode });
    console.log('Đã ghi:', JSON.stringify(out));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
