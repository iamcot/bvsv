import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { AuthContext } from '../scope/auth-context.service.js';

export const IS_PUBLIC = 'bvsv:public';
export const PERMISSIONS = 'bvsv:permissions';

/** Bỏ qua đăng nhập (chỉ cho /health và các endpoint auth). Mặc định MỌI route đều cần đăng nhập. */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC, true);
/** Yêu cầu có đủ các quyền `module.action` (chấp nhận "*"). */
export const RequirePermissions = (...p: string[]): MethodDecorator & ClassDecorator =>
  SetMetadata(PERMISSIONS, p);

export const ALLOW_PASSWORD_CHANGE = 'bvsv:allow-pw-change';
/** Route dùng được khi còn cờ "phải đổi mật khẩu" (đổi mật khẩu, xem thông tin mình, đăng xuất). */
export const AllowPendingPasswordChange = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_PASSWORD_CHANGE, true);

export type AuthedRequest = {
  auth?: AuthContext;
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
  method?: string;
  query?: Record<string, unknown>;
};

/** Lấy ngữ cảnh đăng nhập (user, quyền, scope) trong controller. */
export const Auth = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthContext => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.auth) throw new Error('Auth context missing: route is public or guard not applied');
  return req.auth;
});
