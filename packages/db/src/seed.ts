import { createPrismaClient } from './client.js';
import { hashPassword } from './password.js';
import { DEFAULT_ROLES } from './roles.js';

/**
 * Seed chạy lại được: vai trò dựng sẵn, nút gốc cây tổ chức (công ty + 3 văn phòng đại diện miền), kênh chi lương CK1–CK5/TM,
 * và tài khoản quản trị đầu tiên khi có SEED_ADMIN_USERNAME + SEED_ADMIN_PASSWORD (không ghi đè tài khoản đã có).
 */
async function main(): Promise<void> {
  const prisma = createPrismaClient();
  try {
    for (const role of DEFAULT_ROLES) {
      await prisma.role.upsert({
        where: { code: role.code },
        create: { code: role.code, name: role.name, permissions: [...role.permissions] },
        update: { name: role.name, permissions: [...role.permissions] },
      });
    }
    console.log(`Seeded ${DEFAULT_ROLES.length} roles`);

    const company = await prisma.orgUnit.upsert({
      where: { code: 'SAOVANG' },
      create: { code: 'SAOVANG', name: 'Công ty CP Dịch vụ Bảo vệ Sao Vàng FB', kind: 'company' },
      update: {},
    });
    for (const r of [
      { code: 'MB', name: 'Văn phòng đại diện miền Bắc' },
      { code: 'MT', name: 'Văn phòng đại diện miền Trung' },
      { code: 'MN', name: 'Văn phòng đại diện miền Nam' },
    ]) {
      await prisma.orgUnit.upsert({
        where: { code: r.code },
        create: { ...r, kind: 'region', parentId: company.id },
        update: {},
      });
    }
    console.log('Seeded org units (company + 3 regions)');

    // Kênh chi lương theo mẫu kế toán (CK1–CK5 chuyển khoản, TM tiền mặt). Phí chuyển mặc định 4.400 đ/lượt, sửa ở màn Đơn vị chi & kênh chi.
    const channels = [
      { code: 'CK1', name: 'Chuyển khoản 1', transferFee: 4400 },
      { code: 'CK2', name: 'Chuyển khoản 2', transferFee: 4400 },
      { code: 'CK3', name: 'Chuyển khoản 3', transferFee: 4400 },
      { code: 'CK4', name: 'Chuyển khoản 4', transferFee: 4400 },
      { code: 'CK5', name: 'Chuyển khoản 5', transferFee: 4400 },
      { code: 'TM', name: 'Tiền mặt', transferFee: 0 },
    ];
    for (const [i, c] of channels.entries()) {
      await prisma.payChannel.upsert({
        where: { code: c.code },
        create: { ...c, sortOrder: i },
        update: {},
      });
    }
    console.log(`Seeded ${channels.length} pay channels`);

    const username = process.env.SEED_ADMIN_USERNAME?.trim().toLowerCase();
    const password = process.env.SEED_ADMIN_PASSWORD;
    if (username && password) {
      const existing = await prisma.user.findUnique({ where: { username } });
      if (existing) {
        console.log(`Admin ${username} already exists, left unchanged`);
      } else {
        const admin = await prisma.role.findUniqueOrThrow({ where: { code: 'admin' } });
        const user = await prisma.user.create({
          data: { username, fullName: 'Quản trị hệ thống', passwordHash: await hashPassword(password) },
        });
        await prisma.userRole.create({ data: { userId: user.id, roleId: admin.id, orgUnitId: company.id } });
        console.log(`Created admin ${username}`);
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
