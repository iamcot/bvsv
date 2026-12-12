import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  UseInterceptors,
  applyDecorators,
} from '@nestjs/common';
import type { Scope } from '@bvsv/shared';
import type { Observable } from 'rxjs';
import type { AuthedRequest } from '../auth/auth.decorators.js';
import { getPrisma } from '../prisma/prisma.js';

/** Mã các mục tiêu thử, nhớ vài giây để không truy vấn lại mỗi request; đổi cờ thì gọi `resetTestSiteCache()`. */
let cache: { at: number; ids: Set<string> } | null = null;
const TTL_MS = 5000;

export async function testSiteIds(now = Date.now()): Promise<Set<string>> {
  if (cache && now - cache.at < TTL_MS) return cache.ids;
  const rows = await getPrisma().site.findMany({ where: { isTest: true }, select: { id: true } });
  cache = { at: now, ids: new Set(rows.map((r) => r.id)) };
  return cache.ids;
}
export function resetTestSiteCache(): void {
  cache = null;
}

/** Bỏ mục tiêu thử khỏi phạm vi (thuần, có test). */
export function withoutTestSites(scope: Scope, test: ReadonlySet<string>): Scope {
  if (!test.size) return scope;
  return { ...scope, siteIds: new Set([...scope.siteIds].filter((id) => !test.has(id))) };
}

/**
 * Báo cáo, KPI, lương, doanh thu... tính trên phạm vi đã bỏ mục tiêu thử. Quản trị hệ thống thêm `?includeTest=1`
 * để xem cả dữ liệu thử (kiểm tra trước khi xóa). Màn vận hành (bảng trực, lịch ca, chấm công) không dùng
 * bộ lọc này nên vẫn thấy mục tiêu thử.
 */
@Injectable()
export class ExcludeTestInterceptor implements NestInterceptor {
  async intercept(ctx: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const a = req.auth;
    if (a) {
      const include = req.query?.includeTest === '1' && a.permissions.includes('*');
      if (!include) req.auth = { ...a, scope: withoutTestSites(a.scope, await testSiteIds()) };
    }
    return next.handle();
  }
}

export const ExcludeTestData = (): ClassDecorator & MethodDecorator =>
  applyDecorators(UseInterceptors(ExcludeTestInterceptor));
