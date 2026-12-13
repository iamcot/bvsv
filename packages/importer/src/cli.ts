import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createPrismaClient } from '@bvsv/db';
import {
  commitLegacy,
  commitLegacyCosts,
  commitLegacyReceivables,
  flattenCustomerBranches,
  decodeScript,
  loadCandidates,
  mergeSites,
  splitCustomers,
  pairSites,
  planCostsFromScript,
  planReceivablesFromScript,
  planFromScript,
  type MergeOverrides,
} from './index.js';
import { runImport, type ImportKind } from './run.js';

const USAGE = `Dùng: pnpm --filter @bvsv/importer run import <employees|nvbv|customers> <file.xlsx> [--commit] [--region MN] [--mapping mapping.json]
Mặc định chỉ kiểm tra và in báo cáo (không ghi DB). Thêm --commit để ghi.
--mapping: JSON { "branches": { "cn9": { "name": "...", "regionCode": "MN" } } } đặt tên/miền cho chi nhánh Sao Vàng; "customerBranches": { "Vietinbank": ["Tiền Giang"] } gán chi nhánh của khách vào khách hàng.
Log chỉ in số dòng và loại lỗi, không in dữ liệu cá nhân. File thật để ngoài git (thư mục private-data/).`;

const LEGACY_USAGE = `Dùng: pnpm --filter @bvsv/importer run import <lệnh> ... [--commit]
  legacy-contracts <script.sql> [--unit CN8] [--unit-name "Chi nhánh 8-9"] [--region MN]
      hợp đồng, dòng, phụ lục, danh mục từ DB cũ (script SQL Server, UTF-16); điền liên hệ chi nhánh khách còn trống
  legacy-costs <script.sql>     khoản chi cũ → chi phí theo mục tiêu-tháng (site_costs)
  legacy-receivables <script.sql>
      lịch thanh toán cũ (C_ThanhToan) → lịch phải thu theo tháng (receivables)
  split-customers [--vtb VTB] [--excel file.xlsx]
      tách khách gộp (VietinBank, Indovina) thành nhóm > khách (theo chi nhánh khách có MST) > mục tiêu; --commit sao lưu 4 bảng rồi ghi, không xóa dòng nào
  flatten-customer-branches
      bỏ tầng chi nhánh trùng tên khách (đưa mục tiêu, hợp đồng lên thẳng khách, xóa dòng chi nhánh thừa); --commit sao lưu 3 bảng rồi ghi; chạy lại an toàn
  merge-sites [--overrides f.json] [--list f.tsv]
      ghép mục tiêu trùng (MTxxx từ DB cũ vào mục tiêu từ Excel nhân viên); --list ghi danh sách cặp ra file
Mặc định chỉ đọc DB và in số sẽ tạo/đã có, không ghi gì. Thêm --commit để ghi. Chạy lại nhiều lần không tạo trùng.`;

const argOf = (flags: string[]) => (name: string) => {
  const i = flags.indexOf(name);
  return i >= 0 ? flags[i + 1] : undefined;
};

async function withPrisma<T>(fn: (p: ReturnType<typeof createPrismaClient>) => Promise<T>): Promise<T> {
  const prisma = createPrismaClient();
  try {
    return await fn(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

const done = (commit: boolean) =>
  console.log(commit ? 'Đã ghi vào DB.' : 'Chạy thử: chưa ghi gì vào DB (thêm --commit để ghi).');

async function legacy(file: string | undefined, flags: string[]): Promise<void> {
  if (!file) {
    console.log(LEGACY_USAGE);
    process.exit(1);
  }
  const arg = argOf(flags);
  const commit = flags.includes('--commit');
  const opts = { unitCode: arg('--unit'), unitName: arg('--unit-name'), regionCode: arg('--region') };
  const plan = planFromScript(decodeScript(readFileSync(file)), opts);
  const lines = plan.contracts.reduce((n, c) => n + c.lines.length, 0);
  console.log(
    `Đọc từ DB cũ: ${plan.serviceTypes.length} loại dịch vụ, ${plan.customers.length} khách, ${plan.branches.length} chi nhánh khách, ` +
      `${plan.sites.length} mục tiêu, ${plan.contracts.length} hợp đồng (${lines} dòng, ${plan.contracts.reduce((n, c) => n + c.amendments.length, 0)} phụ lục).`,
  );
  for (const s of plan.skipped) console.log(`  bỏ qua ${s.count} x ${s.what}`);
  if (plan.paymentMismatch.length)
    console.log(
      `  lệch: ${plan.paymentMismatch.length} hợp đồng có tháng lệch lịch thanh toán cũ (chỉ đối chiếu): ` +
        plan.paymentMismatch.map((m) => `${m.number} (${m.months}/${m.of})`).join(', '),
    );
  const r = await withPrisma((p) => commitLegacy(p, plan, { ...opts, dryRun: !commit }));
  console.log(
    `${commit ? 'Đã tạo' : 'Sẽ tạo'}: ${r.serviceTypes} loại dịch vụ, ${r.customers} khách, ${r.branches} chi nhánh khách ` +
      `(+${r.branchContacts} điền liên hệ), ${r.sites} mục tiêu, ${r.contracts.created} hợp đồng (${r.lines} dòng, ${r.amendments} phụ lục). ` +
      `Đã có: ${r.contracts.existing} hợp đồng; ${r.sitesMerged} mục tiêu cũ đã ghép (dùng bản giữ).`,
  );
  done(commit);
}

async function costs(file: string | undefined, flags: string[]): Promise<void> {
  if (!file) {
    console.log(LEGACY_USAGE);
    process.exit(1);
  }
  const commit = flags.includes('--commit');
  const plan = planCostsFromScript(decodeScript(readFileSync(file)));
  const total = plan.costs.reduce((s, c) => s + c.amount, 0);
  console.log(`Đọc từ DB cũ: ${plan.costs.length} khoản chi, tổng ${total.toLocaleString('vi-VN')} đ.`);
  for (const s of plan.skipped) console.log(`  bỏ qua ${s.count} x ${s.what}`);
  const r = await withPrisma((p) => commitLegacyCosts(p, plan, { dryRun: !commit }));
  console.log(
    `${commit ? 'Đã tạo' : 'Sẽ tạo'}: ${r.created} khoản chi → ${r.rows} dòng chi phí mục tiêu, ${r.amount.toLocaleString('vi-VN')} đ ` +
      `(${Object.entries(r.byCategory)
        .map(([k, v]) => `${k} ${v.toLocaleString('vi-VN')}`)
        .join(', ')}). Đã có: ${r.existing}.`,
  );
  if (r.noContract.length) console.log(`  bỏ qua: hợp đồng chưa có trong BVSV: ${r.noContract.join(', ')}`);
  if (r.noLines.length) console.log(`  bỏ qua: hợp đồng không có dòng nào: ${r.noLines.join(', ')}`);
  done(commit);
}

async function receivables(file: string | undefined, flags: string[]): Promise<void> {
  if (!file) {
    console.log(LEGACY_USAGE);
    process.exit(1);
  }
  const commit = flags.includes('--commit');
  const plan = planReceivablesFromScript(decodeScript(readFileSync(file)));
  const total = plan.items.reduce((s, c) => s + c.amount, 0);
  console.log(`Đọc từ DB cũ: ${plan.items.length} kỳ phải thu, tổng ${total.toLocaleString('vi-VN')} đ.`);
  for (const s of plan.skipped) console.log(`  bỏ qua ${s.count} x ${s.what}`);
  const r = await withPrisma((p) => commitLegacyReceivables(p, plan, { dryRun: !commit }));
  console.log(
    `${commit ? 'Đã tạo' : 'Sẽ tạo'}: ${r.created} kỳ phải thu, ${r.amount.toLocaleString('vi-VN')} đ ` +
      `(${r.withAmendment} kỳ gắn phụ lục; theo năm: ${Object.entries(r.byYear)
        .sort()
        .map(([k, v]) => `${k} ${v.toLocaleString('vi-VN')}`)
        .join(', ')}). Đã có: ${r.existing}.`,
  );
  if (r.noContract.length) console.log(`  bỏ qua: hợp đồng chưa có trong BVSV: ${r.noContract.join(', ')}`);
  done(commit);
}

async function merge(flags: string[]): Promise<void> {
  const arg = argOf(flags);
  const commit = flags.includes('--commit');
  const ovFile = arg('--overrides');
  const overrides =
    ovFile && existsSync(ovFile) ? (JSON.parse(readFileSync(ovFile, 'utf8')) as MergeOverrides) : {};
  await withPrisma(async (p) => {
    const { keep, drop } = await loadCandidates(p);
    const r = pairSites(keep, drop, overrides);
    const rows = [
      ['cách', 'mã giữ', 'tên giữ', 'mã cũ (xóa)', 'tên cũ'].join('\t'),
      ...r.pairs.map((x) => [x.how, x.keep.code, x.keep.name, x.drop.code, x.drop.name].join('\t')),
      ...r.ambiguous.map((a) =>
        [
          'cần xem',
          a.site.code,
          a.site.name,
          a.candidates.map((c) => c.code).join(' '),
          a.candidates.map((c) => c.name).join(' | '),
        ].join('\t'),
      ),
    ];
    const list = arg('--list');
    if (list) writeFileSync(list, rows.join('\n') + '\n');
    console.log(
      `Mục tiêu: ${keep.length} từ Excel, ${drop.length} từ DB cũ (MTxxx). Ghép được ${r.pairs.length} cặp ` +
        `(${r.pairs.filter((x) => x.how === 'exact').length} trùng tên, ${r.pairs.filter((x) => x.how === 'loose').length} gần trùng, ` +
        `${r.pairs.filter((x) => x.how === 'manual').length} ghép tay); ${r.ambiguous.length} cần xem tay; ` +
        `${r.unmatchedKeep.length} mục tiêu Excel và ${r.unmatchedDrop.length} mục tiêu cũ không có cặp.`,
    );
    if (!list) for (const line of rows) console.log('  ' + line);
    else console.log(`  Danh sách cặp: ${list}`);
    if (!commit) return done(false);
    const out = await mergeSites(p, r.pairs);
    console.log(`Đã ghép ${out.merged} cặp; chuyển: ${JSON.stringify(out.moved)}`);
    for (const f of out.failed) console.log(`  lỗi ${f.keep} <= ${f.drop}: ${f.error}`);
    if (out.failed.length) process.exitCode = 1;
  });
}

async function split(flags: string[]): Promise<void> {
  const arg = argOf(flags);
  const commit = flags.includes('--commit');
  await withPrisma(async (p) => {
    const r = await splitCustomers(p, { vtbCode: arg('--vtb'), excelPath: arg('--excel'), dryRun: !commit });
    for (const l of r.summary) console.log(l);
    console.log('--- khách (đơn vị cũ → hành động, mã, MST, nhóm, số mục tiêu, số hợp đồng) ---');
    for (const n of r.plan.customers)
      console.log(
        `  ${n.unit.name} → ${n.action} ${n.code} | MST ${n.taxCode ?? '(chưa có, mã tạm)'} | ${n.group} | ${n.unit.sites} mục tiêu | ${n.unit.contracts} HĐ`,
      );
    console.log('--- đơn vị trống, bỏ qua ---');
    for (const u of r.plan.skipped) console.log(`  ${u.code} ${u.name} | MST ${u.taxCode ?? '-'}`);
    console.log('--- mục tiêu chưa gán chi nhánh ---');
    for (const m of r.plan.looseMoves)
      console.log(`  ${m.site.code} ${m.site.name} [${m.site.groupName ?? ''}] → ${m.how}`);
    if (commit) {
      const f = await flattenCustomerBranches(p, { dryRun: false });
      for (const l of f.summary) console.log(l);
    }
    done(commit);
  });
}

async function flatten(flags: string[]): Promise<void> {
  const commit = flags.includes('--commit');
  await withPrisma(async (p) => {
    const r = await flattenCustomerBranches(p, { dryRun: !commit });
    for (const l of r.summary) console.log(l);
    for (const f of r.found)
      console.log(`  ${f.customer} (${f.code}) | ${f.sites} mục tiêu | ${f.contracts} HĐ`);
    done(commit);
  });
}

async function main(): Promise<void> {
  const [kind, file, ...flags] = process.argv.slice(2);
  if (kind === 'legacy-contracts') return legacy(file, flags);
  if (kind === 'legacy-costs') return costs(file, flags);
  if (kind === 'legacy-receivables') return receivables(file, flags);
  if (kind === 'split-customers') return split([file ?? '', ...flags].filter(Boolean));
  if (kind === 'flatten-customer-branches') return flatten([file ?? '', ...flags].filter(Boolean));
  if (kind === 'merge-sites') return merge([file ?? '', ...flags].filter(Boolean));
  if ((kind !== 'employees' && kind !== 'nvbv' && kind !== 'customers') || !file) {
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
