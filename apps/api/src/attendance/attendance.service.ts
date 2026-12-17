import { ConflictException, HttpException, Injectable } from '@nestjs/common';
import {
  checkinWindow,
  distanceMeters,
  hasPermission,
  inWindow,
  shiftOccurrence,
  workDateOf,
  type ShiftOccurrence,
} from '@bvsv/shared';
import { Inject } from '@nestjs/common';
import { loadRules, notify, recipientsOf, scanPostGaps } from '@bvsv/core';
import { BookLockService } from '../book-lock/book-lock.service.js';
import { Clock } from '../common/clock.js';
import { fromDate, found, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere } from '../scope/scope-where.js';
import { photoKeyBelongsTo } from '../storage/uploads.controller.js';
import { STORAGE, type Storage } from '../storage/storage.js';
import { FaceService } from './face.service.js';
import { DayService, toTimes, type Tx } from './day.service.js';

/** Khoảng [đầu tháng, đầu tháng sau) theo giờ VN của một ngày YYYY-MM-DD, trả về thời điểm UTC. */
export function monthRange(workDate: string): { from: Date; to: Date } {
  const [y, m] = workDate.split('-').map(Number) as [number, number];
  const vn = (yy: number, mm: number): Date => new Date(Date.UTC(yy, mm - 1, 1) - 7 * 3600_000);
  return { from: vn(y, m), to: m === 12 ? vn(y + 1, 1) : vn(y, m + 1) };
}

export function reject(code: string, message: string, status = 422): never {
  throw new HttpException({ code, message }, status);
}

export interface PunchInput {
  idempotencyKey: string;
  method: 'qr' | 'manual' | 'remote' | 'face';
  kind: 'in' | 'out';
  siteId: string;
  employeeId?: string;
  qrToken?: string;
  siteQrToken?: string;
  rosterEntryId?: string;
  /** Gán vị trí gác khi chấm vào cho ca chưa có vị trí (người điều động tới). */
  postId?: string;
  lat?: number;
  lng?: number;
  gpsAccuracyM?: number;
  mockLocation?: boolean;
  photoKey?: string;
  note?: string;
  offline?: boolean;
  deviceAt?: string;
  deviceMonotonicMs?: number;
  deviceId?: string;
  /** Thời điểm cuộc gọi nhận ca (chấm hộ từ xa). */
  callAt?: string;
  /** Chấm ra trước khung giờ ra (đã được cán bộ xác nhận). */
  earlyOut?: boolean;
  /** Điểm khớp khuôn mặt do máy chủ tính (không nhận từ client). */
  faceScore?: number;
}

const MAX_OFFLINE_AGE_MS = 7 * 24 * 3600_000;
const MAX_FUTURE_SKEW_MS = 2 * 60_000;
const BAD_ACCURACY_M = 200;

@Injectable()
export class AttendanceService {
  constructor(
    private readonly clock: Clock,
    private readonly days: DayService,
    private readonly faces: FaceService,
    private readonly book: BookLockService,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}
  private get db() {
    return getPrisma();
  }

  private view(
    e: {
      id: string;
      kind: string;
      method: string;
      serverAt: Date;
      siteId: string;
      postId: string | null;
      rosterEntryId: string | null;
      flags: unknown;
    },
    extra: Record<string, unknown> = {},
  ) {
    return {
      id: e.id,
      kind: e.kind,
      method: e.method,
      at: e.serverAt.toISOString(),
      siteId: e.siteId,
      postId: e.postId,
      rosterEntryId: e.rosterEntryId,
      flags: e.flags ?? [],
      duplicate: false,
      ...extra,
    };
  }

  /** Ghi một lượt chấm. Mọi kiểm tra chạy ở server theo giờ máy chủ; idempotent theo `idempotencyKey`. */
  async punch(a: AuthContext, input: PunchInput) {
    const now = this.clock.now();
    const needPerm = input.method === 'remote' ? 'attendance.remote' : 'attendance.write';
    if (!hasPermission(a.permissions, needPerm))
      reject('forbidden', 'Không đủ quyền chấm công theo phương thức này', 403);

    // Idempotency: gửi lại cùng khóa trả lại kết quả cũ, không ghi trùng.
    const dup = await this.db.attendanceEvent.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (dup) {
      if (dup.actorUserId !== a.user.id)
        throw new ConflictException({
          code: 'idempotency_conflict',
          message: 'Khóa idempotency đã dùng bởi người khác',
        });
      return this.view(dup, { duplicate: true });
    }

    const scope = { ...a.scope, at: now };
    if (!scope.siteIds.has(input.siteId))
      reject('site_out_of_scope', 'Mục tiêu không tồn tại hoặc ngoài phạm vi', 404);
    const site = found(await this.db.site.findUnique({ where: { id: input.siteId } }));
    if (!site.isActive) reject('site_inactive', 'Mục tiêu đã ngừng hoạt động');
    if (input.siteQrToken !== undefined && input.siteQrToken !== site.qrToken)
      reject('wrong_site_qr', 'Mã QR không phải của mục tiêu này');

    // Nhân viên: theo id hoặc token thẻ QR (token đã đổi khi nghỉ việc nên thẻ cũ vô hiệu).
    if (input.method === 'qr' && !input.qrToken) reject('qr_required', 'Thiếu mã thẻ QR');
    if (!input.employeeId && !input.qrToken) reject('employee_required', 'Thiếu nhân viên');
    const emp = await this.db.employee.findFirst({
      where: {
        AND: [
          input.qrToken ? { qrToken: input.qrToken } : { id: input.employeeId },
          {
            OR: [
              employeeWhere(scope),
              // F-34: người ngoài danh sách do chính người chấm điều động (lệnh nháp chờ xác nhận) vẫn chấm được tại mục tiêu nhận.
              {
                dispatches: {
                  some: {
                    requestedBy: a.user.id,
                    status: 'draft' as const,
                    toSiteId: input.siteId,
                    fromAt: { lte: now },
                    toAt: { gt: now },
                  },
                },
              },
            ],
          },
        ],
      },
      include: { person: { select: { fullName: true } } },
    });
    if (!emp) reject('employee_not_found', 'Không tìm thấy nhân viên trong phạm vi của bạn', 404);
    if (input.employeeId && input.qrToken && emp.id !== input.employeeId)
      reject('qr_mismatch', 'Thẻ QR không khớp nhân viên');
    if (emp.status !== 'active')
      reject('employee_inactive', 'Nhân viên không ở trạng thái đang làm việc (tạm nghỉ/đã nghỉ/nghỉ ngang)');

    // Bằng chứng theo phương thức.
    if (input.method === 'qr') {
      if (!input.photoKey) reject('photo_required', 'Chấm QR bắt buộc chụp ảnh kèm');
    }
    if (input.method === 'face' && (!input.photoKey || !input.employeeId))
      reject('photo_required', 'Chấm khuôn mặt bắt buộc chọn nhân viên và chụp ảnh');
    // Chọn tay = cán bộ xác nhận người đã có mặt: không bắt lý do (quyết định 11/12/2026).
    if (input.method === 'remote') {
      if (!site.isSingleGuard) reject('not_single_guard', 'Chấm hộ từ xa chỉ dùng cho mục tiêu chốt lẻ');
      if ((input.note ?? '').trim().length < 5)
        reject('call_note_required', 'Chấm hộ từ xa bắt buộc ghi chú cuộc gọi nhận ca');
    }
    if (input.photoKey) {
      if (!photoKeyBelongsTo(input.photoKey, a.user.id) || !(await this.storage.exists(input.photoKey))) {
        reject('photo_invalid', 'Ảnh không tồn tại hoặc không phải do bạn tải lên');
      }
    }

    // Thời điểm hiệu lực: giờ máy chủ; chỉ khi đồng bộ offline mới dùng giờ thiết bị, có giới hạn lệch.
    const flags: string[] = [];
    let at = now;
    if (input.offline) {
      if (!input.deviceAt) reject('device_time_required', 'Lượt chấm offline phải có giờ thiết bị');
      const dev = new Date(input.deviceAt);
      if (
        Number.isNaN(dev.getTime()) ||
        dev.getTime() > now.getTime() + MAX_FUTURE_SKEW_MS ||
        now.getTime() - dev.getTime() > MAX_OFFLINE_AGE_MS
      ) {
        reject('bad_device_time', 'Giờ thiết bị lệch quá cho phép (tương lai hoặc quá 7 ngày)');
      }
      at = dev;
      flags.push('offline', 'device_time');
    }
    if (input.mockLocation) flags.push('mock_gps');
    if (input.method !== 'qr') flags.push(input.method);
    // Chọn tay không chỉ định ca trong lịch (chấm tự do): tính hạn mức tháng.
    if (input.method === 'manual' && !input.rosterEntryId) flags.push('manual_adhoc');
    // Khuôn mặt: so với mẫu đã đăng ký của đúng người được chọn. Không có mẫu / dịch vụ lỗi: gắn cờ để hậu kiểm.
    if (input.method === 'face') {
      const v =
        input.photoKey && input.employeeId ? await this.faces.verify(input.employeeId, input.photoKey) : null;
      const policy = await this.faces.policy();
      let mode: 'flag' | 'block' = policy.unverified;
      let why = 'Chưa đối chiếu được khuôn mặt (chưa có mẫu hoặc dịch vụ nhận diện lỗi)';
      if (!v) flags.push('face_unverified');
      else {
        input.faceScore = v.score;
        if (v.verdict === 'gray') {
          flags.push('face_gray');
          mode = policy.gray;
          why = 'Khuôn mặt chưa đủ chắc chắn khớp';
        } else if (v.verdict === 'mismatch') {
          flags.push('face_mismatch');
          mode = policy.mismatch;
          why = 'Khuôn mặt không khớp với nhân viên được chọn';
        } else mode = 'flag';
      }
      if (mode === 'block' && flags.some((f) => f.startsWith('face_')))
        reject('face_rejected', `${why}. Chụp lại hoặc chọn đúng nhân viên.`);
    }

    // Geofence (trừ chấm hộ từ xa).
    // Ngoài bán kính: vẫn ghi nhận, gắn cờ `out_of_geofence` kèm khoảng cách và mở cảnh báo cho quản lý.
    let distance: number | null = null;
    let outside = false;
    if (input.method !== 'remote') {
      if (input.lat === undefined || input.lng === undefined)
        reject('gps_required', 'Cần vị trí GPS để chấm công');
      if (site.lat !== null && site.lng !== null) {
        distance = distanceMeters(
          { lat: input.lat, lng: input.lng },
          { lat: Number(site.lat), lng: Number(site.lng) },
        );
        if (distance > site.radiusM) {
          outside = true;
          flags.push('out_of_geofence');
        }
      } else flags.push('site_no_geo');
      if ((input.gpsAccuracyM ?? 0) > BAD_ACCURACY_M) flags.push('gps_inaccurate');
    }

    const event = await this.insertSerialized(
      a,
      input,
      emp.id,
      at,
      now,
      flags,
      site.id,
      distance,
      site.radiusM,
    );
    if (outside && distance !== null) {
      await this.openGeofenceAlert(site.id, emp.id, event.row, Math.round(distance), site.radiusM, now);
    }
    const faceFlag = flags.includes('face_mismatch')
      ? 'face_mismatch'
      : flags.includes('face_gray') || flags.includes('face_unverified')
        ? 'face_uncertain'
        : null;
    if (faceFlag) await this.openFaceAlert(faceFlag, site.id, emp.id, event.row, now);
    // Cập nhật ngay cảnh báo thủng vị trí của mục tiêu (đủ người thì tự đóng), không chờ lượt quét của worker.
    if (event.shift) await scanPostGaps(this.db, now, { siteId: site.id }).catch(() => undefined);
    return this.view(event.row, {
      duplicate: false,
      employee: { id: emp.id, fullName: emp.person.fullName },
      shift: event.shift,
      status: event.status,
    });
  }

  private async insertSerialized(
    a: AuthContext,
    input: PunchInput,
    employeeId: string,
    at: Date,
    now: Date,
    flags: string[],
    siteId: string,
    distance: number | null,
    radiusM: number | null = null,
  ) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.db.$transaction((tx) =>
          this.insertTx(tx, a, input, employeeId, at, now, flags, siteId, distance, radiusM),
        );
      } catch (e) {
        const msg = String((e as Error).message);
        if ((/Deadlock|1213/i.test(msg) || (e as { code?: string }).code === 'P2034') && attempt < 5) {
          await new Promise((r) => setTimeout(r, 5 + Math.random() * 20 * attempt));
          continue;
        }
        if ((e as { code?: string }).code === 'P2002' && /idempotency/i.test(msg)) {
          const dup = await this.db.attendanceEvent.findUnique({
            where: { idempotencyKey: input.idempotencyKey },
          });
          if (dup) return { row: dup, shift: null, status: null };
        }
        throw e;
      }
    }
  }

  private async insertTx(
    tx: Tx,
    a: AuthContext,
    input: PunchInput,
    employeeId: string,
    at: Date,
    now: Date,
    flags: string[],
    siteId: string,
    distance: number | null,
    radiusM: number | null = null,
  ) {
    // Khóa hàng nhân viên: hai lượt chấm của cùng một người chạy tuần tự (chống chấm trùng/chồng ca).
    await tx.$queryRaw`SELECT id FROM employees WHERE id = ${employeeId} FOR UPDATE`;

    const today = workDateOf(at);
    const dayOf = (offset: number): string =>
      workDateOf(new Date(toDate(today).getTime() + offset * 86400_000));
    const entries = await tx.rosterEntry.findMany({
      where: {
        employeeId,
        status: 'planned',
        workDate: { in: [dayOf(-1), today, dayOf(1)].map(toDate) },
        ...(input.rosterEntryId ? { id: input.rosterEntryId } : {}),
      },
      include: { shiftTemplate: true },
    });
    if (entries.length === 0) reject('no_roster', 'Nhân viên không có lịch ca quanh thời điểm này');
    const occs = entries.map((e) => ({
      e,
      occ: shiftOccurrence(fromDate(e.workDate) as string, toTimes(e.shiftTemplate)),
    }));

    const events = await tx.attendanceEvent.findMany({
      where: { rosterEntryId: { in: entries.map((e) => e.id) } },
    });
    const voided = new Set(
      events.filter((e) => e.kind === 'void' && e.voidsEventId).map((e) => e.voidsEventId as string),
    );
    const liveOf = (rid: string) =>
      events.filter((e) => e.rosterEntryId === rid && e.kind !== 'void' && !voided.has(e.id));
    const hasIn = (rid: string) => liveOf(rid).some((e) => e.kind === 'in' || e.kind === 'adjust_in');
    const hasOut = (rid: string) => liveOf(rid).some((e) => e.kind === 'out' || e.kind === 'adjust_out');

    // Người đến do điều động/trực thay: chấm vào lúc tới (tới hết ca), không theo khung của người phân ca.
    const pickWindow = (x: { e: { source: string }; occ: ShiftOccurrence }) => {
      // Ra sớm (nhân viên xin về trước giờ ra, cán bộ xác nhận): chấp nhận từ giờ bắt đầu ca, gắn cờ `early_out`.
      if (input.kind === 'out')
        return inWindow(at, input.earlyOut ? x.occ.startAt : x.occ.checkoutFrom, x.occ.checkoutTo);
      const w = checkinWindow(x.occ, x.e.source);
      return inWindow(at, w.from, w.to);
    };
    let candidates = occs.filter((x) => pickWindow(x));
    if (input.kind === 'out') candidates = candidates.filter((x) => hasIn(x.e.id));
    const chosen =
      candidates.find((x) => (input.kind === 'in' ? !hasIn(x.e.id) : !hasOut(x.e.id))) ?? candidates[0];
    if (!chosen) {
      const anyLocked = occs.some((x) => at > x.occ.lockAt);
      const early = occs.some((x) => at < (input.kind === 'in' ? x.occ.checkinFrom : x.occ.checkoutFrom));
      if (input.kind === 'out' && occs.some((x) => pickWindow(x) && !hasIn(x.e.id)))
        reject('no_checkin', 'Chưa có lượt vào của ca này, không thể chấm ra');
      if (anyLocked && !early) reject('locked', 'Ca đã khóa công, sửa bằng đơn giải trình');
      reject('out_of_window', early ? 'Chưa tới khung giờ chấm của ca' : 'Đã quá khung giờ chấm của ca');
    }
    const { e: entry, occ } = chosen;
    if (input.kind === 'out' && input.earlyOut && at < occ.checkoutFrom) flags.push('early_out');
    if (input.kind === 'in' && !entry.postId) {
      if (input.postId) {
        const post = await tx.post.findFirst({ where: { id: input.postId, siteId }, select: { id: true } });
        if (!post) reject('post_invalid', 'Vị trí gác không thuộc mục tiêu này');
        await tx.rosterEntry.update({ where: { id: entry.id }, data: { postId: post.id } });
        entry.postId = post.id;
      } else {
        // Mục tiêu chỉ có một vị trí gác: tự gán vị trí đó.
        const only = await tx.post.findMany({ where: { siteId }, select: { id: true }, take: 2 });
        if (only.length === 1 && only[0]) {
          await tx.rosterEntry.update({ where: { id: entry.id }, data: { postId: only[0].id } });
          entry.postId = only[0].id;
        }
      }
    }
    if (entry.siteId !== siteId) reject('wrong_site', 'Ca của nhân viên không thuộc mục tiêu này');
    await this.book.assertEditable('attendance', entry.workDate, null, a.user.id);
    if (at > occ.lockAt) reject('locked', 'Ca đã khóa công, sửa bằng đơn giải trình');
    const dayRow = await tx.attendanceDay.findUnique({
      where: {
        employeeId_workDate_shiftTemplateId: {
          employeeId,
          workDate: entry.workDate,
          shiftTemplateId: entry.shiftTemplateId,
        },
      },
    });
    if (dayRow?.lockedAt) reject('locked', 'Công ngày đã khóa, sửa bằng đơn giải trình');

    // Hạn mức chỉ tính lượt chọn tay tự do; xác nhận có mặt theo lịch (trang trực ca) không giới hạn.
    if (input.method === 'manual' && !input.rosterEntryId) {
      const { from, to } = monthRange(workDateOf(now));
      const used = await tx.attendanceEvent.count({
        where: {
          actorUserId: a.user.id,
          method: 'manual',
          flags: { path: '$.list', array_contains: 'manual_adhoc' },
          kind: { in: ['in', 'out'] },
          serverAt: { gte: from, lt: to },
        },
      });
      const { manualPunchMonthlyCap: cap } = await loadRules(tx);
      if (used >= cap) reject('manual_cap_reached', `Đã dùng hết ${cap} lượt chọn tay trong tháng`, 429);
    }

    if (input.kind === 'in') {
      if (hasIn(entry.id))
        throw new ConflictException({ code: 'already_checked_in', message: 'Nhân viên đã chấm vào ca này' });
      const open = occs.find(
        (x) =>
          x.e.id !== entry.id &&
          hasIn(x.e.id) &&
          !hasOut(x.e.id) &&
          x.occ.startAt < occ.endAt &&
          occ.startAt < x.occ.endAt,
      );
      if (open)
        throw new ConflictException({
          code: 'overlap',
          message: 'Nhân viên đang có ca khác chưa chấm ra, chồng thời gian',
        });
    } else {
      if (!hasIn(entry.id)) reject('no_checkin', 'Chưa có lượt vào của ca này, không thể chấm ra');
      if (hasOut(entry.id))
        throw new ConflictException({ code: 'already_checked_out', message: 'Nhân viên đã chấm ra ca này' });
    }

    const row = await tx.attendanceEvent.create({
      data: {
        employeeId,
        siteId,
        postId: entry.postId,
        rosterEntryId: entry.id,
        kind: input.kind,
        method: input.method,
        serverAt: at,
        deviceAt: input.deviceAt ? new Date(input.deviceAt) : null,
        deviceMonotonicMs:
          input.deviceMonotonicMs !== undefined ? BigInt(Math.trunc(input.deviceMonotonicMs)) : null,
        offline: Boolean(input.offline),
        actorUserId: a.user.id,
        deviceId: input.deviceId ?? null,
        lat: input.lat ?? null,
        lng: input.lng ?? null,
        gpsAccuracyM: input.gpsAccuracyM ?? null,
        mockLocation: Boolean(input.mockLocation),
        photoKey: input.photoKey ?? null,
        faceScore: input.faceScore ?? null,
        note: input.note?.trim() || null,
        flags: {
          list: flags,
          distanceM: distance === null ? null : Math.round(distance),
          ...(distance !== null && radiusM !== null ? { radiusM } : {}),
          receivedAt: now.toISOString(),
          ...(input.callAt ? { callAt: input.callAt } : {}),
        },
        idempotencyKey: input.idempotencyKey,
      },
    });
    await this.days.recompute(tx, entry.id, now);
    const dayAfter = await tx.attendanceDay.findFirst({ where: { rosterEntryId: entry.id } });
    return {
      row: { ...row, flags: { list: flags } },
      shift: {
        rosterEntryId: entry.id,
        code: entry.shiftTemplate.code,
        name: entry.shiftTemplate.name,
        workDate: fromDate(entry.workDate),
      },
      status: dayAfter?.status ?? null,
    };
  }

  /**
   * Cảnh báo chấm ngoài bán kính cho quản lý: expected = bán kính cấu hình, actual = khoảng cách (mét).
   * Không chặn lượt chấm; lỗi ghi cảnh báo không làm hỏng lượt chấm đã ghi.
   */
  private async openGeofenceAlert(
    siteId: string,
    employeeId: string,
    row: { id: string; postId: string | null; rosterEntryId: string | null },
    distanceM: number,
    radiusM: number,
    now: Date,
  ) {
    try {
      const entry = row.rosterEntryId
        ? await this.db.rosterEntry.findUnique({ where: { id: row.rosterEntryId } })
        : null;
      if (!entry) return;
      const alert = await this.db.alert.create({
        data: {
          kind: 'out_of_geofence',
          siteId,
          // postId để trống: khóa chống trùng (kind, site, post, ca, ngày) không chặn nhiều người cùng ca.
          postId: null,
          employeeId,
          workDate: entry.workDate,
          shiftTemplateId: entry.shiftTemplateId,
          expected: radiusM,
          actual: distanceM,
          // Cấp 2 = hành chính chi nhánh hậu kiểm; không leo thang tiếp.
          level: 2,
          status: 'open',
          openedAt: now,
          resolution: { eventId: row.id },
        },
      });
      // Báo hành chính chi nhánh hậu kiểm (chuông + push).
      await notify(this.db, await recipientsOf(this.db, siteId, 2, now), {
        kind: 'alert',
        alertId: alert.id,
        alertKind: 'out_of_geofence',
        level: 2,
        siteId,
        employeeId,
        shiftTemplateId: entry.shiftTemplateId,
        workDate: entry.workDate.toISOString().slice(0, 10),
        expected: radiusM,
        actual: distanceM,
      });
    } catch {
      /* best effort */
    }
  }

  /**
   * Cảnh báo chấm mặt cho quản lý, không chặn lượt chấm. `face_mismatch` (mức cao): mỗi lượt một cảnh báo, báo hành chính
   * chi nhánh và trưởng phòng/lãnh đạo. `face_uncertain` (vùng xám / chưa đối chiếu, mức thấp): gộp theo mục tiêu/ca/ngày,
   * chỉ báo chuông khi mở cảnh báo mới.
   */
  private async openFaceAlert(
    kind: 'face_mismatch' | 'face_uncertain',
    siteId: string,
    employeeId: string,
    row: { id: string; rosterEntryId: string | null },
    now: Date,
  ) {
    try {
      const entry = row.rosterEntryId
        ? await this.db.rosterEntry.findUnique({ where: { id: row.rosterEntryId } })
        : null;
      if (!entry) return;
      const key = { kind, siteId, workDate: entry.workDate, shiftTemplateId: entry.shiftTemplateId };
      const eventIds = (r: unknown): string[] => {
        const v = (r as { eventIds?: unknown } | null)?.eventIds;
        return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
      };
      if (kind === 'face_uncertain') {
        const open = await this.db.alert.findFirst({
          where: { ...key, status: { in: ['open', 'acknowledged'] } },
        });
        if (open) {
          const ids = eventIds(open.resolution);
          if (ids.includes(row.id)) return;
          await this.db.alert.update({
            where: { id: open.id },
            data: { actual: ids.length + 1, resolution: { eventIds: [...ids, row.id] } },
          });
          return;
        }
      } else {
        const dup = await this.db.alert.findFirst({
          where: { ...key, employeeId, resolution: { path: '$.eventIds', array_contains: row.id } },
        });
        if (dup) return;
      }
      const level = kind === 'face_mismatch' ? 3 : 2;
      const alert = await this.db.alert.create({
        data: {
          ...key,
          postId: null,
          employeeId: kind === 'face_mismatch' ? employeeId : null,
          actual: 1,
          level,
          status: 'open',
          openedAt: now,
          resolution: { eventIds: [row.id] },
        },
      });
      const to = [...(await recipientsOf(this.db, siteId, 2, now))];
      if (kind === 'face_mismatch') to.push(...(await recipientsOf(this.db, siteId, 3, now)));
      await notify(this.db, to, {
        kind: 'alert',
        alertId: alert.id,
        alertKind: kind,
        level,
        siteId,
        employeeId: kind === 'face_mismatch' ? employeeId : undefined,
        shiftTemplateId: entry.shiftTemplateId,
        workDate: entry.workDate.toISOString().slice(0, 10),
      });
    } catch {
      /* best effort */
    }
  }

  /** Hủy một lượt chấm (chấm nhầm) trước khi khóa: thêm sự kiện `void`, không sửa/xóa lượt gốc. */
  async voidEvent(a: AuthContext, eventId: string, reason: string) {
    const now = this.clock.now();
    if (reason.trim().length < 5) reject('reason_required', 'Bắt buộc ghi lý do hủy (tối thiểu 5 ký tự)');
    const orig = found(
      await this.db.attendanceEvent.findFirst({
        where: { id: eventId, site: { id: { in: [...a.scope.siteIds] } } },
      }),
    );
    if (orig.kind !== 'in' && orig.kind !== 'out') reject('not_voidable', 'Chỉ hủy được lượt vào/ra gốc');
    const key = `void:${eventId}`;
    const existing = await this.db.attendanceEvent.findUnique({ where: { idempotencyKey: key } });
    if (existing) return { id: existing.id, duplicate: true };
    if (!orig.rosterEntryId) reject('not_voidable', 'Lượt chấm không gắn ca');
    const entry = found(
      await this.db.rosterEntry.findUnique({
        where: { id: orig.rosterEntryId },
        include: { shiftTemplate: true },
      }),
    );
    const occ = shiftOccurrence(fromDate(entry.workDate) as string, toTimes(entry.shiftTemplate));
    const day = await this.db.attendanceDay.findFirst({ where: { rosterEntryId: entry.id } });
    await this.book.assertEditable('attendance', entry.workDate, null, a.user.id);
    if (now > occ.lockAt || day?.lockedAt) reject('locked', 'Ca đã khóa công, sửa bằng đơn giải trình');
    const row = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM employees WHERE id = ${orig.employeeId} FOR UPDATE`;
      const v = await tx.attendanceEvent.create({
        data: {
          employeeId: orig.employeeId,
          siteId: orig.siteId,
          postId: orig.postId,
          rosterEntryId: orig.rosterEntryId,
          kind: 'void',
          method: 'manual',
          serverAt: now,
          actorUserId: a.user.id,
          note: reason.trim(),
          voidsEventId: orig.id,
          flags: { list: ['void'] },
          idempotencyKey: key,
        },
      });
      await this.days.recompute(tx, entry.id, now);
      return v;
    });
    return { id: row.id, duplicate: false };
  }

  /** Lịch sử chấm trong ngày của một người dùng (màn hình "Lịch sử" trên app). */
  async history(a: AuthContext, workDate: string) {
    const from = new Date(toDate(workDate).getTime() - 7 * 3600_000);
    const rows = await this.db.attendanceEvent.findMany({
      where: { actorUserId: a.user.id, serverAt: { gte: from, lt: new Date(from.getTime() + 86400_000) } },
      orderBy: { serverAt: 'desc' },
      include: {
        employee: { select: { person: { select: { fullName: true } } } },
        site: { select: { code: true, name: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      method: r.method,
      at: r.serverAt.toISOString(),
      employee: r.employee.person.fullName,
      site: r.site,
      note: r.note,
      flags: r.flags,
    }));
  }
}
