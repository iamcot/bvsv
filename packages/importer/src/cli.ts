import { readFileSync } from 'node:fs';
import { runImport, type ImportKind } from './run.js';

const USAGE = `Dùng: pnpm --filter @bvsv/importer import <employees|customers> <file.xlsx> [--commit] [--region MN] [--mapping mapping.json]
Mặc định chỉ kiểm tra và in báo cáo (không ghi DB). Thêm --commit để ghi.
--mapping: JSON { "branches": { "cn9": { "name": "...", "regionCode": "MN" } } } đặt tên/miền cho chi nhánh Sao Vàng; "customerBranches": { "Vietinbank": ["Tiền Giang"] } gán chi nhánh của khách vào khách hàng.
Log chỉ in số dòng và loại lỗi, không in dữ liệu cá nhân. File thật để ngoài git (thư mục private-data/).`;

async function main(): Promise<void> {
  const [kind, file, ...flags] = process.argv.slice(2);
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
