import { Controller, Get } from '@nestjs/common';
import { Auth } from '../auth/auth.decorators.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { MenuBadgesService } from './menu-badges.service.js';

@Controller('menu-badges')
export class MenuBadgesController {
  constructor(private readonly badges: MenuBadgesService) {}

  /** Mọi người đăng nhập đều gọi được; từng bộ đếm tự kiểm tra quyền và phạm vi. */
  @Get()
  get(@Auth() a: AuthContext) {
    return this.badges.compute(a);
  }
}
