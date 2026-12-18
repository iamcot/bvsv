import { Module } from '@nestjs/common';
import { AttendanceModule } from './attendance/attendance.module.js';
import { StorageModule } from './storage/storage.module.js';
import { MenuBadgesModule } from './menu-badges/menu-badges.module.js';
import { AlertsModule } from './alerts/alerts.module.js';
import { HandoversModule } from './handovers/handovers.module.js';
import { InspectionsModule } from './inspections/inspections.module.js';

import { CertificatesModule } from './certificates/certificates.module.js';
import { PayrollModule } from './payroll/payroll.module.js';
import { QualityModule } from './quality/quality.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { UsersModule } from './users/users.module.js';
import { DispatchModule } from './dispatch/dispatch.module.js';
import { RequestsModule } from './requests/requests.module.js';
import { ReplacementsModule } from './replacements/replacements.module.js';
import { TimesheetModule } from './timesheet/timesheet.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { AdminModule } from './admin/admin.module.js';
import { RemindersModule } from './reminders/reminders.module.js';
import { BookLockModule } from './book-lock/book-lock.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ContractsModule } from './contracts/contracts.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { EmployeesModule } from './employees/employees.module.js';
import { GovernanceModule } from './governance/governance.module.js';
import { GeoModule } from './geo/geo.module.js';
import { HealthController } from './health/health.controller.js';
import { OrgModule } from './org/org.module.js';
import { PeopleModule } from './people/people.module.js';
import { RosterModule } from './roster/roster.module.js';
import { ShiftsModule } from './shifts/shifts.module.js';
import { SitesModule } from './sites/sites.module.js';

@Module({
  imports: [
    AuthModule,
    BookLockModule,
    RemindersModule,
    AdminModule,
    StorageModule,
    AttendanceModule,
    DispatchModule,
    AlertsModule,
    MenuBadgesModule,
    HandoversModule,
    InspectionsModule,

    CertificatesModule,
    QualityModule,
    PayrollModule,
    NotificationsModule,
    UsersModule,
    RequestsModule,
    ReplacementsModule,
    TimesheetModule,
    ReportsModule,
    PeopleModule,
    CustomersModule,
    OrgModule,
    SitesModule,
    ContractsModule,
    EmployeesModule,
    ShiftsModule,
    RosterModule,
    GovernanceModule,
    GeoModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
