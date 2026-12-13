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

    // Danh mục vị trí (service_types): upsert theo mã, không ghi đè tên/giờ đã sửa tay.
    // Xóa các mục đã tắt hoạt động mà chưa dòng hợp đồng nào dùng.
    const removed = await prisma.serviceType.deleteMany({ where: { isActive: false, lines: { none: {} } } });
    const positions: [string, string, number, 'all_days' | 'workdays'][] = [
      ['VT1201', '12/24 Tất cả các ngày trong tuần', 12, 'all_days'],
      ['VT12HC', '12/24 Hành chính (T2-T6)', 12, 'workdays'],
      ['VT2401', '24/24 Tất cả các ngày trong tuần', 24, 'all_days'],
      ['VT2402', '24/24 Tất cả các ngày trong tuần (PGD)', 24, 'all_days'],
      ['VT3601', '36/48 Tất cả các ngày trong tuần', 36, 'all_days'],
      ['VT8HC1', '8/24 Hành chính (T2-T6)', 8, 'workdays'],
      ['VT901', '9/24 Tất cả các ngày trong tuần', 9, 'all_days'],
      ['VT10HC1', '10/24 Hành chính (T2-T6)', 10, 'workdays'],
    ];
    for (const [code, name, hoursPerDay, schedule] of positions) {
      await prisma.serviceType.upsert({
        where: { code },
        create: { code, name, hoursPerDay, schedule },
        update: {},
      });
    }
    console.log(`Seeded ${positions.length} position types, removed ${removed.count} unused inactive`);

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
