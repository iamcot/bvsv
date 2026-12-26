import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { AuditService } from '../audit/audit.service.js';
import { getPrisma } from '../prisma/prisma.js';
import { rootDir } from './backup.service.js';

/**
 * Dọn dữ liệu thử "từ chấm công trở lên": mọi thứ sinh ra từ vận hành hằng ngày. Giữ nguyên danh mục và dữ liệu
 * nhập từ DB cũ (tài khoản, tổ chức, khách, mục tiêu, vị trí, nhân sự, ca mẫu, định biên, hợp đồng, phải thu, chi
 * phí, mức lương, cấu hình, nhật ký vết). Chỉ chạy khi máy chủ bật ALLOW_TEST_RESET=1 (demo/thử nghiệm; bản chạy
 * thật để tắt). TRUNCATE không kích hoạt trigger chống xóa của attendance_events.
 */
export const RESET_TABLES: { table: string; label: string }[] = [
  { table: 'attendance_events', label: 'Lượt chấm công' },
  { table: 'attendance_days', label: 'Công ngày' },
  { table: 'staff_punches', label: 'Lượt tự chấm của cán bộ, nhân viên' },
  { table: 'correction_requests', label: 'Đơn giải trình' },
  { table: 'approval_actions', label: 'Lượt duyệt đơn' },
  { table: 'timesheet_periods', label: 'Kỳ công' },
  { table: 'dispatches', label: 'Lệnh điều động' },
  { table: 'roster_entries', label: 'Lịch ca' },
  { table: 'shift_handovers', label: 'Bàn giao ca' },
  { table: 'alerts', label: 'Cảnh báo' },
  { table: 'notifications', label: 'Thông báo' },
  { table: 'acceptance_reports', label: 'Biên bản nghiệm thu' },
  { table: 'payroll_lines', label: 'Dòng bảng lương' },
  { table: 'payroll_runs', label: 'Bảng lương' },
];

export const resetEnabled = (env: NodeJS.ProcessEnv = process.env) => env.ALLOW_TEST_RESET === '1';

@Injectable()
export class TestResetService {
  constructor(private readonly audit: AuditService) {}

  /** Chạy scripts/backup.sh và chờ xong; lỗi thì dừng, không xóa gì. Tách ra để test thay thế. */
  backup: () => Promise<void> = () =>
    new Promise((resolve, reject) => {
      const root = rootDir(process.env);
      const script = path.join(root, 'scripts', 'backup.sh');
      if (!existsSync(script))
        return reject(new ConflictException('Không thấy scripts/backup.sh trên máy chủ.'));
      const child = spawn('bash', [script, '--tag', 'pre-reset'], {
        cwd: root,
        env: process.env,
        stdio: 'ignore',
      });
      child.on('error', reject);
      child.on('exit', (code) =>
        code === 0
          ? resolve()
          : reject(
              new ConflictException(
                'Sao lưu trước khi xóa thất bại, chưa xóa gì. Xem trang Sao lưu dữ liệu.',
              ),
            ),
      );
    });

  async status() {
    const db = getPrisma();
    const items = [];
    for (const t of RESET_TABLES) {
      const [row] = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT COUNT(*) AS n FROM \`${t.table}\``);
      items.push({ ...t, rows: Number(row?.n ?? 0) });
    }
    return { enabled: resetEnabled(), items };
  }

  async reset(actorId: string, confirm: string, ip?: string) {
    if (!resetEnabled())
      throw new ForbiddenException('Máy chủ này không bật xóa dữ liệu thử (ALLOW_TEST_RESET=1 trong .env).');
    if (confirm !== 'XOA') throw new ConflictException('Gõ XOA để xác nhận.');
    const before = await this.status();
    await this.backup();
    const db = getPrisma();
    await db.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS=0');
        try {
          for (const t of RESET_TABLES) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${t.table}\``);
        } finally {
          await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS=1');
        }
      },
      { timeout: 120_000 },
    );
    const deleted = Object.fromEntries(before.items.map((i) => [i.table, i.rows]));
    await this.audit.append({
      actorUserId: actorId,
      action: 'test_data.reset',
      entity: 'system',
      entityId: 'ops-data',
      before: deleted,
      ip,
    });
    return { ok: true, deleted };
  }
}
