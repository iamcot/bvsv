import { Injectable, Logger } from '@nestjs/common';
import { hasPermission, workDateOf } from '@bvsv/shared';
import { Clock } from '../common/clock.js';
import { toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { contractWhere, employeeWhere, siteWhere } from '../scope/scope-where.js';

/** red = việc gấp, orange = cần chú ý, gray = số tham khảo. */
export type BadgeTone = 'red' | 'orange' | 'gray';
export type MenuBadge = { count: number; tone: BadgeTone };

const addDays = (ymd: string, n: number) =>
  new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Số việc chờ xử lý cho các mục menu (khóa = đường dẫn mục menu, có thể kèm `?query`). Mỗi bộ đếm chỉ chạy khi người dùng
 * có quyền xem mục đó và luôn lọc theo phạm vi; lỗi ở một bộ đếm không làm hỏng các bộ khác. Bộ đếm = 0 thì không trả.
 * Cảnh báo, giải trình chờ duyệt, tiếp nhận, phản ánh, sự cố do giao diện tự đếm (theo đơn vị đang làm việc).
 */
@Injectable()
export class MenuBadgesService {
  private readonly log = new Logger(MenuBadgesService.name);
  constructor(private readonly clock: Clock) {}
  private get db() {
    return getPrisma();
  }

  async compute(a: AuthContext): Promise<Record<string, MenuBadge>> {
    const can = (p: string) => hasPermission(a.permissions, p);
    const scope = { ...a.scope, at: this.clock.now() };
    const now = this.clock.now();
    const today = workDateOf(now);
    const d = (ymd: string) => toDate(ymd);
    const in30 = d(addDays(today, 30));
    const in7 = d(addDays(today, 7));
    const todayD = d(today);
    const sites = siteWhere(a.scope);
    const siteIds = { in: [...a.scope.siteIds] };
    const unitIds = { in: [...a.scope.unitIds] };
    const out: Record<string, MenuBadge> = {};
    const put = (keys: string | string[], count: number, tone: BadgeTone) => {
      if (count > 0) for (const k of [keys].flat()) out[k] = { count, tone };
    };
    const job = (name: string, ok: boolean, fn: () => Promise<void>) =>
      ok
        ? fn().catch((e: unknown) => this.log.warn(`badge ${name}: ${e instanceof Error ? e.message : e}`))
        : Promise.resolve();

    await Promise.all([
      // Khách có hợp đồng nhưng chưa có MST.
      job('customers', can('sites.write'), async () => {
        const n = await this.db.customer.count({
          where: { taxCode: null, contracts: { some: contractWhere(a.scope) } },
        });
        put('/quan-tri/khach-hang', n, 'orange');
      }),
      // Mục tiêu đang hoạt động chưa có định biên nào.
      job('staffing', can('sites.write') || can('staffing.write'), async () => {
        const n = await this.db.site.count({
          where: {
            AND: [sites, { isActive: true }, { NOT: { posts: { some: { requirements: { some: {} } } } } }],
          },
        });
        put(['/quan-tri/dinh-bien', '/quan-tri/muc-tieu'], n, 'orange');
      }),
      // Hợp đồng dịch vụ hết hạn trong 30 ngày (≤ 7 ngày: đỏ).
      job('contracts', can('contracts.read'), async () => {
        const where = { AND: [contractWhere(a.scope), { status: 'active' as const }] };
        const [n, soon] = await Promise.all([
          this.db.contract.count({ where: { AND: [where, { endDate: { gte: todayD, lte: in30 } }] } }),
          this.db.contract.count({ where: { AND: [where, { endDate: { gte: todayD, lte: in7 } }] } }),
        ]);
        put('/quan-tri/hop-dong', n, soon ? 'red' : 'orange');
      }),
      // Hợp đồng lao động hết hạn trong 30 ngày.
      job('labor', can('people.write'), async () => {
        const n = await this.db.laborContract.count({
          where: {
            status: 'active',
            endDate: { not: null, lte: in30 },
            employee: employeeWhere(scope),
          },
        });
        put('/quan-tri/hop-dong-lao-dong', n, 'orange');
      }),
      // Lệnh điều động chờ tôi xác nhận.
      job('dispatch', can('dispatch.write'), async () => {
        const n = await this.db.dispatch.count({
          where: {
            status: 'draft',
            NOT: { requestedBy: a.user.id },
            OR: [{ fromSiteId: siteIds }, { employee: { orgUnitId: unitIds } }],
          },
        });
        put('/quan-tri/dieu-dong', n, 'red');
      }),
      // Bàn giao ca chưa xác nhận.
      job('handover', can('roster.read'), async () => {
        const n = await this.db.shiftHandover.count({ where: { status: 'draft', siteId: siteIds } });
        put('/quan-tri/ban-giao-ca', n, 'orange');
      }),
      // Kỳ công đã qua cuối kỳ mà chưa chốt.
      job('periods', can('timesheet.close'), async () => {
        const n = await this.db.timesheetPeriod.count({
          where: { orgUnitId: unitIds, status: { not: 'closed' }, toDate: { lt: todayD } },
        });
        put('/quan-tri/ky-cong', n, 'orange');
      }),
      // Ngày công chưa khóa dù đã qua hạn (hôm qua trở về trước 2 ngày).
      job('timesheet', can('timesheet.read'), async () => {
        const n = await this.db.attendanceDay.count({
          where: { siteId: siteIds, lockedAt: null, workDate: { lt: d(addDays(today, -2)) } },
        });
        put('/quan-tri/bang-cong', n, 'gray');
      }),
      // Biên bản nghiệm thu: nháp chờ duyệt, đã duyệt chờ xác nhận.
      job('acceptance', can('contracts.write'), async () => {
        const [draft, approved] = await Promise.all([
          this.db.acceptanceReport.count({ where: { siteId: siteIds, status: 'draft' } }),
          this.db.acceptanceReport.count({ where: { siteId: siteIds, status: 'approved' } }),
        ]);
        put('/quan-tri/hop-dong/nghiem-thu?tab=phe-duyet', draft, 'orange');
        put('/quan-tri/hop-dong/nghiem-thu?tab=xac-nhan', approved, 'orange');
      }),
      // Bảng lương nháp chưa chốt.
      job('payroll', can('payroll.read'), async () => {
        const n = await this.db.payrollRun.count({ where: { orgUnitId: unitIds, status: 'draft' } });
        put(['/quan-tri/luong-phu-cap', '/quan-tri/cong-tinh-luong'], n, 'orange');
      }),
      // Mục tiêu quá 30 ngày chưa được kiểm tra.
      job('inspections', can('reports.read'), async () => {
        const since = d(addDays(today, -30));
        const n = await this.db.site.count({
          where: {
            AND: [
              sites,
              { isActive: true },
              { NOT: { inspections: { some: { inspectDate: { gte: since } } } } },
            ],
          },
        });
        put('/quan-tri/kiem-tra-muc-tieu', n, 'orange');
      }),
      // Lỗi chưa khắc phục / chưa xác minh; quá hạn thì đỏ.
      job('violations', can('reports.read'), async () => {
        const open = { siteId: siteIds, status: { in: ['open' as const, 'fixed' as const] } };
        const [n, late] = await Promise.all([
          this.db.inspectionViolation.count({ where: open }),
          this.db.inspectionViolation.count({ where: { ...open, dueDate: { lt: todayD } } }),
        ]);
        put('/quan-tri/khac-phuc', n, late ? 'red' : 'orange');
      }),
      // Chứng chỉ hết hạn trong 30 ngày hoặc đã hết hạn.
      job('certificates', can('people.read'), async () => {
        const where = {
          expiresOn: { not: null, lte: in30 },
          employee: { AND: [employeeWhere(scope), { status: 'active' as const }] },
        };
        const [n, expired] = await Promise.all([
          this.db.employeeCertificate.count({ where }),
          this.db.employeeCertificate.count({ where: { ...where, expiresOn: { lt: todayD } } }),
        ]);
        put('/quan-tri/han-chung-chi', n, expired ? 'red' : 'orange');
      }),
      // Khóa đào tạo sắp diễn ra (14 ngày) mà chưa có người đăng ký.
      job('training', can('people.read'), async () => {
        const n = await this.db.trainingCourse.count({
          where: {
            status: 'planned',
            startsOn: { gte: todayD, lte: d(addDays(today, 14)) },
            attendees: { none: {} },
          },
        });
        put('/quan-tri/ke-hoach-dao-tao', n, 'gray');
      }),
      // Nhân sự dự phòng sẵn sàng.
      job('standby', can('people.read'), async () => {
        const n = await this.db.employee.count({
          where: { AND: [employeeWhere(scope), { status: 'standby' }] },
        });
        put('/quan-tri/du-phong', n, 'gray');
      }),
      // Tài khoản chưa có vai trò (tự đăng ký chờ cấp quyền).
      job('users', can('users.write'), async () => {
        const n = await this.db.user.count({ where: { status: 'active', roles: { none: {} } } });
        put('/quan-tri/tai-khoan', n, 'orange');
      }),
      // Ủy quyền sắp hết hạn trong 7 ngày.
      job('delegations', can('delegations.write'), async () => {
        const n = await this.db.delegation.count({
          where: { toAt: { gte: now, lte: new Date(now.getTime() + 7 * 86_400_000) } },
        });
        put('/quan-tri/uy-quyen', n, 'gray');
      }),
    ]);
    return out;
  }
}
