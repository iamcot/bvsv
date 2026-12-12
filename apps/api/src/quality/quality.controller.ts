import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { dateStr, pageSchema } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { QualityService } from './quality.service.js';

const id = z.string().length(36);
const severity = z.enum(['minor', 'major', 'critical']).default('minor');
const listQuery = pageSchema.extend({
  siteId: id.optional(),
  status: z.enum(['open', 'handling', 'closed']).optional(),
  from: dateStr.optional(),
  to: dateStr.optional(),
});
const complaintSchema = z.object({
  siteId: id,
  receivedOn: dateStr,
  reporter: z.string().trim().max(100).optional(),
  content: z.string().trim().min(1).max(2000),
  severity,
});
const incidentSchema = z.object({
  siteId: id,
  occurredAt: z.string().datetime({ offset: true }),
  category: z.enum(['theft', 'fire', 'intrusion', 'fight', 'accident', 'property_damage', 'other']),
  severity,
  description: z.string().trim().min(1).max(2000),
  action: z.string().trim().max(1000).optional(),
});
const commendationSchema = z.object({
  siteId: id,
  employeeId: id.optional(),
  awardedOn: dateStr,
  title: z.string().trim().min(1).max(200),
  reason: z.string().trim().max(1000).optional(),
  amount: z.number().int().min(0).max(1_000_000_000).optional(),
});
const handleSchema = z.object({ note: z.string().trim().min(1).max(1000) });
const closeSchema = z.object({ resolution: z.string().trim().min(1).max(1000) });

/** Phản ánh khách hàng, sự cố an ninh, thi đua khen thưởng (D4). Xem = reports.read; ghi = roster.write. */
@Controller('quality')
export class QualityController {
  constructor(private readonly svc: QualityService) {}

  @Post('complaints')
  @RequirePermissions('roster.write')
  addComplaint(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.addComplaint(a, complaintSchema.parse(b), r.ip);
  }
  @Get('complaints')
  @RequirePermissions('reports.read')
  complaints(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.listComplaints(a, listQuery.parse(q));
  }
  @Post('complaints/:id/handle')
  @HttpCode(200)
  @RequirePermissions('roster.write')
  handle(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.handleComplaint(a, i, handleSchema.parse(b).note, r.ip);
  }
  @Post('complaints/:id/close')
  @HttpCode(200)
  @RequirePermissions('roster.write')
  closeComplaint(
    @Auth() a: AuthContext,
    @Param('id') i: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.svc.closeComplaint(a, i, closeSchema.parse(b).resolution, r.ip);
  }

  @Post('incidents')
  @RequirePermissions('attendance.write')
  addIncident(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.addIncident(a, incidentSchema.parse(b), r.ip);
  }
  @Get('incidents')
  @RequirePermissions('reports.read')
  incidents(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.listIncidents(a, listQuery.parse(q));
  }
  @Post('incidents/:id/close')
  @HttpCode(200)
  @RequirePermissions('roster.write')
  closeIncident(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.closeIncident(a, i, closeSchema.parse(b).resolution, r.ip);
  }

  @Post('commendations')
  @RequirePermissions('roster.write')
  addCommendation(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.addCommendation(a, commendationSchema.parse(b), r.ip);
  }
  @Get('commendations')
  @RequirePermissions('reports.read')
  commendations(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.listCommendations(a, listQuery.parse(q));
  }
}
