import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { EmployeesModule } from './employees/employees.module.js';
import { HealthController } from './health/health.controller.js';
import { OrgModule } from './org/org.module.js';
import { PeopleModule } from './people/people.module.js';
import { RosterModule } from './roster/roster.module.js';
import { ShiftsModule } from './shifts/shifts.module.js';
import { SitesModule } from './sites/sites.module.js';

@Module({
  imports: [
    AuthModule,
    PeopleModule,
    CustomersModule,
    OrgModule,
    SitesModule,
    EmployeesModule,
    ShiftsModule,
    RosterModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
