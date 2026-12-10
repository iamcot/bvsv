import { Controller, Get } from '@nestjs/common';
import type { Health } from '@bvsv/shared';

/** Mở cho giám sát uptime (không cần đăng nhập). */
@Controller('health')
export class HealthController {
  @Get()
  check(): Health {
    return { ok: true, service: 'api', at: new Date().toISOString() };
  }
}
