import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_REPO } from '../audit/audit.repo.js';
import { PrismaAuditRepo } from '../audit/prisma-audit.repo.js';
import { AUTH_CONFIG, loadAuthConfig } from '../common/config.js';
import { createKv, KV } from '../common/kv.js';
import { ZodExceptionFilter } from '../common/http-exceptions.js';
import { getPrisma } from '../prisma/prisma.js';
import { AuthContextService } from '../scope/auth-context.service.js';
import { ACCESS_REPO } from './access.repo.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { LoginThrottle } from './login-throttle.js';
import { PrismaAccessRepo } from './prisma-access.repo.js';
import { RegistrationService } from './registration.service.js';
import { SessionRevocations } from './session-revocations.js';

@Global()
@Module({
  controllers: [AuthController],
  providers: [
    { provide: AUTH_CONFIG, useFactory: () => loadAuthConfig() },
    { provide: KV, useFactory: () => createKv() },
    { provide: ACCESS_REPO, useFactory: () => new PrismaAccessRepo(getPrisma) },
    { provide: AUDIT_REPO, useFactory: () => new PrismaAuditRepo(getPrisma) },
    AuthService,
    AuthContextService,
    AuditService,
    LoginThrottle,
    SessionRevocations,
    RegistrationService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ZodExceptionFilter },
  ],
  exports: [ACCESS_REPO, AuthContextService, AuditService, AUTH_CONFIG, KV, LoginThrottle, SessionRevocations],
})
export class AuthModule {}
