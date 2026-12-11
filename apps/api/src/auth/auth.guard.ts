import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasPermission } from '@bvsv/shared';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';
import { AuthContextService } from '../scope/auth-context.service.js';
import { ALLOW_PASSWORD_CHANGE, IS_PUBLIC, PERMISSIONS, type AuthedRequest } from './auth.decorators.js';
import { verifyJwt } from './jwt.js';
import { SessionRevocations } from './session-revocations.js';

/** Guard toàn cục: xác thực Bearer, nạp scope, kiểm quyền. Route không đánh dấu @Public đều bị chặn nếu thiếu token. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly contexts: AuthContextService,
    private readonly revoked: SessionRevocations,
    @Inject(AUTH_CONFIG) private readonly cfg: AuthConfig,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    const raw = Array.isArray(header) ? header[0] : header;
    const token = raw?.startsWith('Bearer ') ? raw.slice(7).trim() : '';
    const claims = token ? verifyJwt(token, this.cfg.jwtSecret) : null;
    if (!claims || (await this.revoked.isRevoked(claims.sid)))
      throw new UnauthorizedException('Chưa đăng nhập hoặc phiên hết hạn');

    // "Phạm vi làm việc" (lọc sẵn miền/chi nhánh): chỉ cho GET, để ghi/sửa luôn kiểm trên scope đầy đủ.
    const wu = req.method === 'GET' ? req.query?.workUnit : undefined;
    const workUnitId = typeof wu === 'string' && /^[\w-]{1,64}$/.test(wu) ? wu : undefined;
    const auth = await this.contexts.load(claims.sub, claims.sid, new Date(), workUnitId);
    if (!auth) throw new UnauthorizedException('Tài khoản không còn hiệu lực');
    req.auth = auth;
    if (auth.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE, targets))
      throw new ForbiddenException({
        code: 'password_change_required',
        message: 'Cần đổi mật khẩu trước khi tiếp tục',
      });

    const needed = this.reflector.getAllAndOverride<string[] | undefined>(PERMISSIONS, targets) ?? [];
    if (!needed.every((p) => hasPermission(auth.permissions, p)))
      throw new ForbiddenException('Không đủ quyền');
    return true;
  }
}
