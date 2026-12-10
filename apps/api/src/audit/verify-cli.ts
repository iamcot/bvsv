import { AuditService } from './audit.service.js';
import { PrismaAuditRepo } from './prisma-audit.repo.js';
import { closePrisma, getPrisma } from '../prisma/prisma.js';

/** pnpm --filter @bvsv/api audit:verify — thoát mã 1 nếu chuỗi nhật ký bị sửa/đứt. */
const broken = await new AuditService(new PrismaAuditRepo(getPrisma)).verify();
await closePrisma();
if (broken === null) console.log('Audit chain OK');
else {
  console.error(`Audit chain BROKEN at row id ${broken}`);
  process.exit(1);
}
