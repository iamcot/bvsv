import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { HealthController } from './health/health.controller.js';
import { CustomersModule } from './customers/customers.module.js';
import { PeopleModule } from './people/people.module.js';

@Module({ imports: [AuthModule, PeopleModule, CustomersModule], controllers: [HealthController] })
export class AppModule {}
