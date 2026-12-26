import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AuthContextService } from '../scope/auth-context.service.js';
import { getPrisma } from '../prisma/prisma.js';
import { STORAGE, type Storage } from '../storage/storage.js';
import { resetTestSiteCache } from '../test-sites/exclude-test.js';
import { TestResetService } from './test-reset.service.js';

/** Bảng có dữ liệu phát sinh khi vận hành tại một mục tiêu (theo thứ tự xóa: bảng con trước). */
export const SITE_TEST_TABLES: { key: string; label: string; count: string }[] = [
  {
    key: 'attendance_events',
    label: 'Lượt chấm công',
    count: 'SELECT COUNT(*) n FROM attendance_events WHERE site_id = ?',
  },
  {
    key: 'attendance_days',
    label: 'Công ngày',
    count: 'SELECT COUNT(*) n FROM attendance_days WHERE site_id = ?',
  },
  {
    key: 'correction_requests',
    label: 'Đơn giải trình / nghỉ / đổi ca (theo ca của mục tiêu)',
    count:
      'SELECT COUNT(*) n FROM correction_requests WHERE roster_entry_id IN (SELECT id FROM roster_entries WHERE site_id = ?)',
  },
  { key: 'alerts', label: 'Cảnh báo', count: 'SELECT COUNT(*) n FROM alerts WHERE site_id = ?' },
  {
    key: 'shift_handovers',
    label: 'Bàn giao ca',
    count: 'SELECT COUNT(*) n FROM shift_handovers WHERE site_id = ?',
  },
  {
    key: 'dispatches',
    label: 'Lệnh điều động',
    count: 'SELECT COUNT(*) n FROM dispatches WHERE to_site_id = ? OR from_site_id = ?',
  },
  {
    key: 'roster_entries',
    label: 'Lịch ca',
    count: 'SELECT COUNT(*) n FROM roster_entries WHERE site_id = ?',
  },
  {
    key: 'acceptance_reports',
    label: 'Biên bản nghiệm thu',
    count: 'SELECT COUNT(*) n FROM acceptance_reports WHERE site_id = ?',
  },
  {
    key: 'site_inspections',
    label: 'Phiếu kiểm tra mục tiêu',
    count: 'SELECT COUNT(*) n FROM site_inspections WHERE site_id = ?',
  },
  {
    key: 'inspection_violations',
    label: 'Vi phạm kiểm tra',
    count: 'SELECT COUNT(*) n FROM inspection_violations WHERE site_id = ?',
  },
  {
    key: 'customer_complaints',
    label: 'Khiếu nại',
    count: 'SELECT COUNT(*) n FROM customer_complaints WHERE site_id = ?',
  },
  {
    key: 'security_incidents',
    label: 'Sự cố',
    count: 'SELECT COUNT(*) n FROM security_incidents WHERE site_id = ?',
  },
  {
    key: 'commendations',
    label: 'Khen thưởng',
    count: 'SELECT COUNT(*) n FROM commendations WHERE site_id = ?',
  },
  {
    key: 'site_costs',
    label: 'Chi phí mục tiêu',
    count: 'SELECT COUNT(*) n FROM site_costs WHERE site_id = ?',
  },
];

const nOf = (r: { n: bigint | number }[]): number => Number(r[0]?.n ?? 0);

/**
 * Mục tiêu thử: bật cờ `sites.is_test`; mọi dữ liệu vận hành tại mục tiêu (kể cả do nhân viên thật thao tác) là
 * dữ liệu thử. Báo cáo/lương bỏ mục tiêu thử (xem `ExcludeTestData`). Một nút xóa sạch dữ liệu thử của mục tiêu.
 * Không cho tắt cờ khi còn dữ liệu thử (nếu không dữ liệu thử sẽ lẫn vào báo cáo thật): xóa trước rồi mới tắt.
 */
@Injectable()
export class TestSitesService {
  constructor(
    private readonly audit: AuditService,
    private readonly reset: TestResetService,
    private readonly contexts: AuthContextService,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}

  private get db() {
    return getPrisma();
  }

  private async site(id: string) {
    const s = await this.db.site.findUnique({
      where: { id },
      select: { id: true, code: true, name: true, isTest: true },
    });
    if (!s) throw new NotFoundException('Không tìm thấy mục tiêu');
    return s;
  }

  async counts(siteId: string) {
    const items = [];
    for (const t of SITE_TEST_TABLES) {
      const params = t.count.split('?').length - 1;
      const rows = await this.db.$queryRawUnsafe<{ n: bigint }[]>(t.count, ...Array(params).fill(siteId));
      items.push({ key: t.key, label: t.label, rows: nOf(rows) });
    }
    return items;
  }

  /** Danh sách mục tiêu thử + số dòng dữ liệu thử còn lại. */
  async list() {
    const sites = await this.db.site.findMany({
      where: { isTest: true },
      select: { id: true, code: true, name: true },
      orderBy: { code: 'asc' },
    });
    const out = [];
    for (const s of sites) {
      const items = await this.counts(s.id);
      out.push({ ...s, items, total: items.reduce((x, i) => x + i.rows, 0) });
    }
    return out;
  }

  async enable(actorId: string, siteId: string, ip?: string) {
    const s = await this.site(siteId);
    if (!s.isTest) {
      await this.db.site.update({ where: { id: siteId }, data: { isTest: true } });
      await this.after(actorId, 'test_site.enable', s, ip);
    }
    return { ok: true };
  }

  async disable(actorId: string, siteId: string, ip?: string) {
    const s = await this.site(siteId);
    if (!s.isTest) return { ok: true };
    const left = (await this.counts(siteId)).reduce((x, i) => x + i.rows, 0);
    if (left > 0)
      throw new ConflictException(
        `Mục tiêu còn ${left} dòng dữ liệu thử. Bấm "Xóa dữ liệu thử" trước rồi mới tắt chế độ thử.`,
      );
    await this.db.site.update({ where: { id: siteId }, data: { isTest: false } });
    await this.after(actorId, 'test_site.disable', s, ip);
    return { ok: true };
  }

  private async after(actorId: string, action: string, s: { id: string; code: string }, ip?: string) {
    resetTestSiteCache();
    await this.contexts.invalidateAll();
    await this.audit.append({
      actorUserId: actorId,
      action,
      entity: 'site',
      entityId: s.id,
      after: { code: s.code },
      ip,
    });
  }

  /** Xóa mọi dữ liệu thử của mục tiêu. Sao lưu trước; gõ đúng mã mục tiêu để xác nhận; nhật ký vết giữ nguyên. */
  async purge(actorId: string, siteId: string, confirm: string, ip?: string, skipBackup = false) {
    const s = await this.site(siteId);
    if (!s.isTest) throw new ConflictException('Mục tiêu này không ở chế độ thử, không xóa được.');
    if (confirm.trim().toUpperCase() !== s.code.toUpperCase())
      throw new ConflictException(`Gõ đúng mã mục tiêu (${s.code}) để xác nhận.`);
    const before = await this.counts(siteId);
    if (before.every((i) => i.rows === 0)) return { ok: true, deleted: {}, files: 0 };
    if (!skipBackup) await this.reset.backup();
    const db = this.db;
    const keys = await this.photoKeys(siteId);
    await db.$transaction(
      async (tx) => {
        const ro = '(SELECT id FROM roster_entries WHERE site_id = ?)';
        const run = (sql: string, ...p: string[]) => tx.$executeRawUnsafe(sql, ...p);
        // Lượt chấm có thể trỏ nhau (lượt hủy → lượt gốc): xóa cả cụm nên tạm bỏ kiểm tra khóa ngoại.
        await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS=0');
        try {
          await run('DELETE FROM attendance_events WHERE site_id = ?', siteId);
        } finally {
          await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS=1');
        }
        await run('DELETE FROM attendance_days WHERE site_id = ?', siteId);
        await run(
          `DELETE FROM approval_actions WHERE request_id IN (SELECT id FROM correction_requests WHERE roster_entry_id IN ${ro})`,
          siteId,
        );
        await run(`DELETE FROM correction_requests WHERE roster_entry_id IN ${ro}`, siteId);
        await run('DELETE FROM alerts WHERE site_id = ?', siteId);
        await run('DELETE FROM shift_handovers WHERE site_id = ?', siteId);
        await run(`UPDATE dispatches SET roster_entry_id = NULL WHERE roster_entry_id IN ${ro}`, siteId);
        await tx.$executeRawUnsafe(
          'DELETE FROM dispatches WHERE to_site_id = ? OR from_site_id = ?',
          siteId,
          siteId,
        );
        await run('DELETE FROM roster_entries WHERE site_id = ?', siteId);
        await run('DELETE FROM acceptance_reports WHERE site_id = ?', siteId);
        await run('DELETE FROM inspection_violations WHERE site_id = ?', siteId);
        await run('DELETE FROM site_inspections WHERE site_id = ?', siteId);
        await run('DELETE FROM customer_complaints WHERE site_id = ?', siteId);
        await run('DELETE FROM security_incidents WHERE site_id = ?', siteId);
        await run('DELETE FROM commendations WHERE site_id = ?', siteId);
        await run('DELETE FROM site_costs WHERE site_id = ?', siteId);
      },
      { timeout: 120_000 },
    );
    let files = 0;
    for (const k of keys) {
      try {
        await this.storage.delete(k);
        files++;
      } catch {
        /* file đã mất: bỏ qua */
      }
    }
    const deleted = Object.fromEntries(before.filter((i) => i.rows).map((i) => [i.key, i.rows]));
    await this.audit.append({
      actorUserId: actorId,
      action: 'test_site.purge',
      entity: 'site',
      entityId: siteId,
      before: { code: s.code, ...deleted },
      after: { files },
      ip,
    });
    return { ok: true, deleted, files };
  }

  /** Một nút xóa mọi dữ liệu thử: tất cả mục tiêu thử và nhân viên thử. Sao lưu một lần; gõ XOA để xác nhận. */
  async purgeAll(actorId: string, confirm: string, ip?: string) {
    if (confirm.trim().toUpperCase() !== 'XOA') throw new ConflictException('Gõ XOA để xác nhận.');
    const sites = await this.list();
    const emps = await this.listEmployees();
    const todo = [...sites.filter((s) => s.total > 0), ...emps.filter((e) => e.total > 0)];
    if (!todo.length) return { ok: true, sites: 0, employees: 0, files: 0 };
    await this.reset.backup();
    let files = 0;
    let nSites = 0;
    let nEmps = 0;
    for (const s of sites.filter((x) => x.total > 0)) {
      files += (await this.purge(actorId, s.id, s.code, ip, true)).files;
      nSites++;
    }
    for (const e of emps.filter((x) => x.total > 0)) {
      files += (await this.purgeEmployee(actorId, e.id, 'XOA', ip, true)).files;
      nEmps++;
    }
    return { ok: true, sites: nSites, employees: nEmps, files };
  }

  // ---- nhân viên thử ----------------------------------------------------

  private async employee(id: string) {
    const e = await this.db.employee.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        isTest: true,
        person: { select: { fullName: true } },
        user: { select: { id: true } },
      },
    });
    if (!e) throw new NotFoundException('Không tìm thấy nhân viên');
    return e;
  }

  private static readonly EMP_COUNTS: { key: string; label: string; sql: string }[] = [
    {
      key: 'attendance_events',
      label: 'Lượt chấm công',
      sql: 'SELECT COUNT(*) n FROM attendance_events WHERE employee_id = ?',
    },
    {
      key: 'attendance_days',
      label: 'Công ngày',
      sql: 'SELECT COUNT(*) n FROM attendance_days WHERE employee_id = ?',
    },
    {
      key: 'staff_punches',
      label: 'Lượt tự chấm',
      sql: 'SELECT COUNT(*) n FROM staff_punches WHERE employee_id = ?',
    },
    {
      key: 'staff_face_requests',
      label: 'Ảnh khuôn mặt chờ duyệt',
      sql: 'SELECT COUNT(*) n FROM staff_face_requests WHERE employee_id = ?',
    },
    {
      key: 'correction_requests',
      label: 'Đơn giải trình / nghỉ / đổi ca',
      sql: 'SELECT COUNT(*) n FROM correction_requests WHERE employee_id = ?',
    },
    { key: 'alerts', label: 'Cảnh báo', sql: 'SELECT COUNT(*) n FROM alerts WHERE employee_id = ?' },
    {
      key: 'dispatches',
      label: 'Lệnh điều động',
      sql: 'SELECT COUNT(*) n FROM dispatches WHERE employee_id = ? OR replaces_employee_id = ?',
    },
    {
      key: 'roster_entries',
      label: 'Lịch ca',
      sql: 'SELECT COUNT(*) n FROM roster_entries WHERE employee_id = ?',
    },
    {
      key: 'notifications',
      label: 'Thông báo của tài khoản',
      sql: 'SELECT COUNT(*) n FROM notifications WHERE user_id IN (SELECT id FROM users WHERE employee_id = ?)',
    },
  ];

  async employeeCounts(id: string) {
    const out = [];
    for (const t of TestSitesService.EMP_COUNTS) {
      const n = t.sql.split('?').length - 1;
      const rows = await this.db.$queryRawUnsafe<{ n: bigint }[]>(t.sql, ...Array(n).fill(id));
      out.push({ key: t.key, label: t.label, rows: nOf(rows) });
    }
    return out;
  }

  async listEmployees() {
    const emps = await this.db.employee.findMany({
      where: { isTest: true },
      select: { id: true, code: true, person: { select: { fullName: true } } },
      orderBy: { code: 'asc' },
    });
    const out = [];
    for (const e of emps) {
      const items = await this.employeeCounts(e.id);
      out.push({
        id: e.id,
        code: `…${e.code.slice(-4)}`,
        name: e.person.fullName,
        items,
        total: items.reduce((x, i) => x + i.rows, 0),
      });
    }
    return out;
  }

  async enableEmployee(actorId: string, id: string, ip?: string) {
    const e = await this.employee(id);
    if (!e.isTest) {
      await this.db.employee.update({ where: { id }, data: { isTest: true } });
      await this.audit.append({
        actorUserId: actorId,
        action: 'test_employee.enable',
        entity: 'employee',
        entityId: id,
        ip,
      });
    }
    return { ok: true };
  }

  async disableEmployee(actorId: string, id: string, ip?: string) {
    const e = await this.employee(id);
    if (!e.isTest) return { ok: true };
    const left = (await this.employeeCounts(id)).reduce((x, i) => x + i.rows, 0);
    if (left > 0)
      throw new ConflictException(
        `Nhân viên còn ${left} dòng dữ liệu thử. Xóa dữ liệu thử trước rồi mới tắt chế độ thử.`,
      );
    await this.db.employee.update({ where: { id }, data: { isTest: false } });
    await this.audit.append({
      actorUserId: actorId,
      action: 'test_employee.disable',
      entity: 'employee',
      entityId: id,
      ip,
    });
    return { ok: true };
  }

  /** Xóa mọi dữ liệu thử của một nhân viên thử (gõ XOA để xác nhận). Hồ sơ nhân viên và tài khoản giữ nguyên. */
  async purgeEmployee(actorId: string, id: string, confirm: string, ip?: string, skipBackup = false) {
    const e = await this.employee(id);
    if (!e.isTest) throw new ConflictException('Nhân viên này không ở chế độ thử, không xóa được.');
    if (confirm.trim().toUpperCase() !== 'XOA') throw new ConflictException('Gõ XOA để xác nhận.');
    const before = await this.employeeCounts(id);
    if (before.every((i) => i.rows === 0)) return { ok: true, deleted: {}, files: 0 };
    if (!skipBackup) await this.reset.backup();
    const keys = (
      await this.db.$queryRawUnsafe<{ k: string | null }[]>(
        'SELECT photo_key k FROM attendance_events WHERE employee_id = ? AND photo_key IS NOT NULL',
        id,
      )
    ).flatMap((r) => (r.k ? [r.k] : []));
    await this.db.$transaction(
      async (tx) => {
        const run = (sql: string, ...p: string[]) => tx.$executeRawUnsafe(sql, ...p);
        await run('SET FOREIGN_KEY_CHECKS=0');
        try {
          await run('DELETE FROM attendance_events WHERE employee_id = ?', id);
          await run(
            'DELETE FROM approval_actions WHERE request_id IN (SELECT id FROM correction_requests WHERE employee_id = ?)',
            id,
          );
          await run('DELETE FROM correction_requests WHERE employee_id = ?', id);
        } finally {
          await run('SET FOREIGN_KEY_CHECKS=1');
        }
        await run('DELETE FROM attendance_days WHERE employee_id = ?', id);
        await run('DELETE FROM staff_punches WHERE employee_id = ?', id);
        await run('DELETE FROM staff_face_requests WHERE employee_id = ?', id);
        await run('DELETE FROM alerts WHERE employee_id = ?', id);
        await run(
          'UPDATE dispatches SET roster_entry_id = NULL WHERE employee_id = ? OR replaces_employee_id = ?',
          id,
          id,
        );
        await run('DELETE FROM dispatches WHERE employee_id = ? OR replaces_employee_id = ?', id, id);
        await run('DELETE FROM roster_entries WHERE employee_id = ?', id);
        await run(
          'DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE employee_id = ?)',
          id,
        );
      },
      { timeout: 120_000 },
    );
    let files = 0;
    for (const k of keys) {
      try {
        await this.storage.delete(k);
        files++;
      } catch {
        /* file đã mất */
      }
    }
    const deleted = Object.fromEntries(before.filter((i) => i.rows).map((i) => [i.key, i.rows]));
    await this.audit.append({
      actorUserId: actorId,
      action: 'test_employee.purge',
      entity: 'employee',
      entityId: id,
      before: { code: e.code, ...deleted },
      after: { files },
      ip,
    });
    return { ok: true, deleted, files };
  }

  private async photoKeys(siteId: string): Promise<string[]> {
    const q = async (sql: string) =>
      (await this.db.$queryRawUnsafe<{ k: string | null }[]>(sql, siteId)).flatMap((r) => (r.k ? [r.k] : []));
    return [
      ...(await q('SELECT photo_key k FROM attendance_events WHERE site_id = ? AND photo_key IS NOT NULL')),
      ...(await q('SELECT proof_key k FROM acceptance_reports WHERE site_id = ? AND proof_key IS NOT NULL')),
      ...(await q(
        'SELECT photo_key k FROM inspection_violations WHERE site_id = ? AND photo_key IS NOT NULL',
      )),
      ...(await q(
        'SELECT i.photo_key k FROM site_inspection_items i JOIN site_inspections s ON s.id = i.inspection_id WHERE s.site_id = ? AND i.photo_key IS NOT NULL',
      )),
    ];
  }
}
