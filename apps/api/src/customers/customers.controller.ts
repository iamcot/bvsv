import { Controller, Get } from '@nestjs/common';
import { Auth, RequirePermissions } from '../auth/auth.decorators.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { CustomersService } from './customers.service.js';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @RequirePermissions('people.read')
  list(@Auth() auth: AuthContext) {
    return this.customers.list(auth.scope);
  }
}
