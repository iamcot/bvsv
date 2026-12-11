import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';
import { AuditService } from '../audit/audit.service.js';
import { AuthContextService, type AuthContext } from '../scope/auth-context.service.js';
import { AllowPendingPasswordChange, Auth, Public, type AuthedRequest } from './auth.decorators.js';
import { AuthService, type TokenPair } from './auth.service.js';
import { RegistrationService } from './registration.service.js';

const loginSchema = z.object({
  username: z.string({ error: 'Thiếu tên đăng nhập' }).min(1).max(64),
  password: z.string({ error: 'Thiếu mật khẩu' }).min(1).max(200),
  client: z.enum(['web', 'mobile']).default('mobile'),
  deviceId: z.string().length(36).optional(),
});
const registerSchema = z.object({
  cccd: z
    .string()
    .trim()
    .regex(/^(\d{9}|\d{12})$/, 'CCCD gồm 12 số (hoặc CMND 9 số)'),
  phone: z.string().trim().min(9).max(20),
  password: z.string().min(8).max(200),
});
const refreshSchema = z.object({ refreshToken: z.string().min(20).max(200).optional() });
const changePasswordSchema = z.object({
  oldPassword: z.string().min(1),
  newPassword: z.string().min(8).max(200),
});

interface Res {
  setHeader(k: string, v: string): void;
}
const COOKIE = 'bvsv_rt';

function readCookie(req: AuthedRequest, name: string): string | undefined {
  const raw = req.headers.cookie;
  const h = Array.isArray(raw) ? raw.join(';') : raw;
  return h
    ?.split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly registration: RegistrationService,
    private readonly contexts: AuthContextService,
    @Inject(AUTH_CONFIG) private readonly cfg: AuthConfig,
  ) {}

  /** Web: refresh token nằm trong cookie httpOnly. Mobile: trả trong body. */
  private respond(
    pair: TokenPair,
    client: 'web' | 'mobile',
    res: Res,
  ): Omit<TokenPair, 'refreshToken'> & { refreshToken?: string } {
    if (client === 'web') {
      res.setHeader(
        'Set-Cookie',
        `${COOKIE}=${pair.refreshToken}; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=${this.cfg.refreshTtlSec}${this.cfg.secureCookie ? '; Secure' : ''}`,
      );
      const { refreshToken: _omit, ...rest } = pair;
      void _omit;
      return rest;
    }
    return pair;
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Res) {
    const b = loginSchema.parse(body);
    try {
      const pair = await this.auth.login(b.username, b.password, b.deviceId ?? null);
      await this.audit.append({
        actorUserId: pair.user.id,
        action: 'auth.login',
        entity: 'user',
        entityId: pair.user.id,
        ip: req.ip,
      });
      return this.respond(pair, b.client, res);
    } catch (e) {
      await this.audit.append({
        actorUserId: null,
        action: 'auth.login_failed',
        entity: 'user',
        entityId: b.username.trim().toLowerCase().slice(0, 64),
        ip: req.ip,
      });
      throw e;
    }
  }

  /** Nhân viên tự đăng ký bằng SĐT + CCCD (khớp hồ sơ nhân sự). Không trả token: đăng nhập sau khi đăng ký. */
  @Public()
  @Post('register')
  register(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.registration.register(registerSchema.parse(body), req.ip);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body() body: unknown, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Res) {
    const fromBody = refreshSchema.parse(body ?? {}).refreshToken;
    const token = fromBody ?? readCookie(req, COOKIE);
    if (!token) throw new UnauthorizedException('Thiếu refresh token');
    const pair = await this.auth.refresh(token);
    // Có token trong body = mobile; chỉ có cookie = web.
    return this.respond(pair, fromBody ? 'mobile' : 'web', res);
  }

  @Post('logout')
  @AllowPendingPasswordChange()
  @HttpCode(204)
  async logout(
    @Auth() a: AuthContext,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Res,
  ): Promise<void> {
    await this.auth.logout(a.sessionId);
    res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=0`);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'auth.logout',
      entity: 'user',
      entityId: a.user.id,
      ip: req.ip,
    });
  }

  @Post('change-password')
  @AllowPendingPasswordChange()
  @HttpCode(204)
  async changePassword(
    @Auth() a: AuthContext,
    @Body() body: unknown,
    @Req() req: AuthedRequest,
  ): Promise<void> {
    const b = changePasswordSchema.parse(body);
    await this.auth.changePassword(a.user.id, a.sessionId, b.oldPassword, b.newPassword);
    await this.contexts.invalidate(a.user.id);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'auth.change_password',
      entity: 'user',
      entityId: a.user.id,
      ip: req.ip,
    });
  }

  @Get('me')
  @AllowPendingPasswordChange()
  me(@Auth() a: AuthContext) {
    return {
      user: a.user,
      mustChangePassword: a.mustChangePassword,
      permissions: a.permissions,
      homeUnitId: a.homeUnitId ?? null,
      scope: { unitIds: [...a.scope.unitIds], siteIds: [...a.scope.siteIds] },
    };
  }
}
