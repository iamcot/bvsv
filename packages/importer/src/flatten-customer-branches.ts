import type { PrismaClient } from '@bvsv/db';
import { fold } from './normalize.js';

/**
 * Bỏ tầng thừa "chi nhánh trùng tên khách". Script split-customers giữ dòng `customer_branches` cũ khi tạo khách mới
 * nên cây thành Khách > Chi nhánh (cùng tên) > Mục tiêu. Script này đưa mục tiêu và hợp đồng của chi nhánh đó lên
 * thẳng khách (customer_branch_id = NULL) rồi xóa dòng chi nhánh trùng tên. Chi nhánh khác tên (PGD...) giữ nguyên.
 * Chạy lại không có tác dụng phụ.
 */
export interface FlattenResult {
  found: { branchId: string; code: string; customer: string; sites: number; contracts: number }[];
  summary: string[];
  backup?: string;
}

const BACKUP_TABLES = ['customer_branches', 'sites', 'contracts'];

export async function flattenCustomerBranches(
  prisma: PrismaClient,
  opts: { dryRun: boolean },
): Promise<FlattenResult> {
  const branches = await prisma.customerBranch.findMany({
    include: { customer: { select: { name: true } }, _count: { select: { sites: true, contracts: true } } },
  });
  const dup = branches.filter((b) => fold(b.name) === fold(b.customer.name));
  const found = dup.map((b) => ({
    branchId: b.id,
    code: b.code,
    customer: b.customer.name,
    sites: b._count.sites,
    contracts: b._count.contracts,
  }));
  const summary = [
    `Chi nhánh trùng tên khách: ${found.length} (mục tiêu ${found.reduce((n, f) => n + f.sites, 0)}, hợp đồng ${found.reduce((n, f) => n + f.contracts, 0)}).`,
  ];
  if (opts.dryRun || found.length === 0) return { found, summary };

  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 12);
  for (const t of BACKUP_TABLES)
    await prisma.$executeRawUnsafe(`CREATE TABLE \`bak_${stamp}_flat_${t}\` AS SELECT * FROM \`${t}\``);
  summary.push(`Đã sao lưu ${BACKUP_TABLES.join(', ')} → bak_${stamp}_flat_*`);
  const ids = dup.map((b) => b.id);
  await prisma.$transaction(
    async (tx) => {
      await tx.site.updateMany({
        where: { customerBranchId: { in: ids } },
        data: { customerBranchId: null },
      });
      await tx.contract.updateMany({
        where: { customerBranchId: { in: ids } },
        data: { customerBranchId: null },
      });
      await tx.customerBranch.deleteMany({ where: { id: { in: ids } } });
    },
    { timeout: 120_000 },
  );
  return { found, summary, backup: stamp };
}
