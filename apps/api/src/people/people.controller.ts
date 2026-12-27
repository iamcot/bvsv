import { Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions } from '../auth/auth.decorators.js';
import { AuthContextService, type AuthContext } from '../scope/auth-context.service.js';
import { PeopleService } from './people.service.js';

const querySchema = z.object({
  q: z.string().max(100).optional(),
  unit: z.string().max(32).optional(),
  status: z
    .enum(['active', 'suspended', 'resigned', 'abandoned', 'standby', 'pending', 'rejected'])
    .optional(),
  division: z.enum(['guard', 'office']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

@Controller('people')
export class PeopleController {
  constructor(
    private readonly people: PeopleService,
    private readonly contexts: AuthContextService,
  ) {}

  /**
   * Gọi sau khi nhập Excel ghi xong: nhập tạo chi nhánh/mục tiêu mới thẳng trong DB, nên phạm vi đã cache
   * (5 phút) của mọi người dùng phải làm mới, nếu không nhân sự mới sẽ không hiện trong danh sách.
   */
  @Post('import-done')
  @HttpCode(204)
  @RequirePermissions('people.write')
  async importDone(): Promise<void> {
    await this.contexts.invalidateAll();
  }

  @Get('units')
  @RequirePermissions('people.read')
  units(@Auth() auth: AuthContext) {
    return this.people.units(auth.scope);
  }

  @Get()
  @RequirePermissions('people.read')
  list(@Auth() auth: AuthContext, @Query() raw: Record<string, unknown>) {
    return this.people.list(auth.scope, querySchema.parse(raw));
  }
}
