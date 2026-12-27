import { notify } from '@bvsv/core';
import { GooglePlaces, PlacesError } from '../geo/places.js';
import { randomBytes } from 'node:crypto';
import { Inject, Injectable, NotFoundException, Logger } from '@nestjs/common';
import { decryptField, encryptField, loadEncryptionKey, type StaffWorkplace } from '@bvsv/db';
import {
  DEFAULT_STAFF_CONFIG,
  distanceMeters,
  enrollmentProblems,
  type EnrollAngle,
  FACE_MAX_SAMPLES,
  STAFF_ATTENDANCE_KEY,
  staffConfigSchema,
  staffTimeFlags,
  vnMinutes,
  STAFF_FLAG_LABEL,
  STAFF_NOTIFY_FLAGS,
  staffWorkplaceSchema,
  summarizeStaffDay,
  workDateOf,
  type StaffConfig,
} from '@bvsv/shared';
import { reject } from '../attendance/attendance.service.js';
import { FaceService } from '../attendance/face.service.js';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { STORAGE, type Storage } from '../storage/storage.js';
import { photoKeyBelongsTo } from '../storage/uploads.controller.js';

export interface StaffPunchInput {
  idempotencyKey: string;
  kind: 'in' | 'out';
  lat?: number;
  lng?: number;
  gpsAccuracyM?: number;
  photoKey?: string;
}

type Image = { buf: Buffer; ext: string; contentType: string };
type Row = {
  id: string;
  kind: string;
  serverAt: Date;
  flags: unknown;
  distanceM: number | null;
  radiusM: number | null;
  photoKey: string | null;
  lat: unknown;
  lng: unknown;
};

const flagsOf = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);
const asPunch = (r: Row) => ({
  id: r.id,
  kind: r.kind as 'in' | 'out',
  at: r.serverAt,
  flags: flagsOf(r.flags),
  distanceM: r.distanceM,
  radiusM: r.radiusM,
  hasPhoto: Boolean(r.photoKey),
  hasGeo: r.lat !== null && r.lng !== null,
});
const addDays = (date: string, n: number) =>
  new Date(toDate(date).getTime() + n * 86400_000).toISOString().slice(0, 10);

/**
 * Cán bộ, nhân viên tự chấm công trên điện thoại. Đi trễ hay ở ngoài vị trí vẫn ghi nhận và tính đủ công,
 * chỉ gắn cờ để quản lý xem. Không đụng tới chấm công bảo vệ theo lịch ca.
 */
@Injectable()
export class StaffAttendanceService {
  constructor(
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly faces: FaceService,
    @Inject(STORAGE) private readonly storage: Storage,
    private readonly places: GooglePlaces,
  ) {}
  private get db() {
    return getPrisma();
  }

  // ---- Cấu hình ----

  async config(): Promise<StaffConfig> {
    const row = await this.db.setting.findUnique({ where: { key: STAFF_ATTENDANCE_KEY } });
    const p = staffConfigSchema.safeParse(row?.value ?? {});
    return p.success ? p.data : DEFAULT_STAFF_CONFIG;
  }

  async setConfig(a: AuthContext, input: unknown, ip?: string): Promise<StaffConfig> {
    const before = await this.config();
    const value = staffConfigSchema.parse(input);
    const known = await this.db.user.findMany({
      where: { id: { in: value.notifyUserIds }, status: 'active' },
      select: { id: true },
    });
    value.notifyUserIds = known.map((u) => u.id);
    await this.db.setting.upsert({
      where: { key: STAFF_ATTENDANCE_KEY },
      create: { key: STAFF_ATTENDANCE_KEY, value, updatedBy: a.user.id },
      update: { value, updatedBy: a.user.id },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'staff_attendance.config_update',
      entity: 'setting',
      entityId: STAFF_ATTENDANCE_KEY,
      before,
      after: value,
      ip,
    });
    return value;
  }

  /** Tài khoản đang hoạt động có thể chọn làm người nhận thông báo. */
  async recipientCandidates() {
    return this.db.user.findMany({
      where: { status: 'active' },
      select: { id: true, username: true, fullName: true },
      orderBy: { fullName: 'asc' },
      take: 1000,
    });
  }

  /** Báo cho danh sách đã chọn. Lỗi thông báo không được làm hỏng lượt chấm. */
  private async notifyOddPunch(
    name: string,
    punch: { id: string; kind: string; serverAt: Date; distanceM: number | null },
    flags: string[],
  ) {
    const odd = flags.filter((f) => STAFF_NOTIFY_FLAGS.includes(f));
    if (!odd.length) return;
    try {
      const { notifyUserIds } = await this.config();
      if (!notifyUserIds.length) return;
      const min = vnMinutes(punch.serverAt);
      const hm = `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
      const what = odd.map((f) =>
        f === 'out_of_range' && punch.distanceM !== null
          ? `${STAFF_FLAG_LABEL[f]} (cách ${(punch.distanceM / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km)`
          : STAFF_FLAG_LABEL[f],
      );
      await notify(this.db, notifyUserIds, {
        kind: 'staff_punch',
        employeeName: name,
        message: `Chấm ${punch.kind === 'in' ? 'vào' : 'ra'} lúc ${hm}: ${what.join(', ')}.`,
        refId: punch.id,
      });
    } catch (e) {
      new Logger('StaffAttendance').error(`notify failed: ${(e as Error).message}`);
    }
  }

  /** Các đơn vị trong phạm vi kèm nơi làm việc đã khai (nếu có). */
  async workplaces(a: AuthContext) {
    const units = await this.db.orgUnit.findMany({
      where: { id: { in: [...a.scope.unitIds] }, isActive: true },
      include: { staffWorkplace: true },
      orderBy: { code: 'asc' },
    });
    return {
      items: units.map((u) => ({
        orgUnitId: u.id,
        parentId: u.parentId,
        kind: u.kind,
        name: u.name,
        workplace: u.staffWorkplace
          ? {
              address: u.staffWorkplace.address,
              lat: Number(u.staffWorkplace.lat),
              lng: Number(u.staffWorkplace.lng),
              startTime: u.staffWorkplace.startTime,
              endTime: u.staffWorkplace.endTime,
              radiusM: u.staffWorkplace.radiusM,
              allowOutside: u.staffWorkplace.allowOutside,
            }
          : null,
      })),
    };
  }

  async setWorkplace(a: AuthContext, orgUnitId: string, input: unknown, ip?: string) {
    if (!a.scope.unitIds.has(orgUnitId)) throw new NotFoundException('Không tìm thấy đơn vị');
    const data = staffWorkplaceSchema.parse(input);
    await this.db.staffWorkplace.upsert({
      where: { orgUnitId },
      create: { orgUnitId, ...data },
      update: data,
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'staff_attendance.workplace_update',
      entity: 'org_unit',
      entityId: orgUnitId,
      before: null,
      after: data,
      ip,
    });
    return { ok: true };
  }

  async removeWorkplace(a: AuthContext, orgUnitId: string, ip?: string) {
    if (!a.scope.unitIds.has(orgUnitId)) throw new NotFoundException('Không tìm thấy đơn vị');
    await this.db.staffWorkplace.deleteMany({ where: { orgUnitId } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'staff_attendance.workplace_remove',
      entity: 'org_unit',
      entityId: orgUnitId,
      before: null,
      after: null,
      ip,
    });
    return { ok: true };
  }

  /** Nơi làm việc gần nhất trên cây đơn vị (chính đơn vị, rồi đơn vị cha). */
  private async workplaceOf(orgUnitId: string) {
    let id: string | null = orgUnitId;
    for (let depth = 0; id && depth < 6; depth++) {
      const u: {
        parentId: string | null;
        name: string;
        staffWorkplace: StaffWorkplace | null;
      } | null = await this.db.orgUnit.findUnique({
        where: { id },
        select: { parentId: true, name: true, staffWorkplace: true },
      });
      if (!u) return null;
      if (u.staffWorkplace) return { unitName: u.name, ...u.staffWorkplace };
      id = u.parentId;
    }
    return null;
  }

  private async rulesFor(orgUnitId: string) {
    const [cfg, place] = await Promise.all([this.config(), this.workplaceOf(orgUnitId)]);
    return {
      method: cfg.method,
      lateAfterMin: cfg.lateAfterMin,
      workdays: cfg.workdays,
      startTime: place?.startTime ?? cfg.startTime,
      endTime: place?.endTime ?? cfg.endTime,
      radiusM: place?.radiusM ?? cfg.radiusM,
      allowOutside: place?.allowOutside ?? true,
      workplace: place
        ? { name: place.unitName, address: place.address, lat: Number(place.lat), lng: Number(place.lng) }
        : null,
    };
  }

  // ---- Của tôi ----

  private async myEmployee(a: AuthContext) {
    const u = await this.db.user.findUnique({
      where: { id: a.user.id },
      select: { employee: { select: { id: true, orgUnitId: true, status: true, faceStatus: true } } },
    });
    return u?.employee ?? null;
  }

  private async requireEmployee(a: AuthContext) {
    const e = await this.myEmployee(a);
    if (!e) reject('no_employee', 'Tài khoản chưa gắn với hồ sơ nhân viên. Liên hệ Hành chính.', 403);
    if (e.status !== 'active') reject('employee_inactive', 'Hồ sơ không ở trạng thái đang làm việc');
    return e;
  }

  private async faceState(e: { id: string; faceStatus: string }) {
    if (e.faceStatus === 'enrolled') return 'ok' as const;
    const last = await this.db.staffFaceRequest.findFirst({
      where: { employeeId: e.id },
      orderBy: { createdAt: 'desc' },
      select: { status: true },
    });
    if (last?.status === 'pending') return 'pending' as const;
    return last?.status === 'rejected' ? ('rejected' as const) : ('none' as const);
  }

  /** Trạng thái hôm nay, 7 ngày gần đây và quy tắc đang áp dụng cho người đăng nhập. */
  async me(a: AuthContext) {
    const e = await this.myEmployee(a);
    if (!e || e.status !== 'active') return { linked: false as const };
    const today = workDateOf(this.clock.now());
    const [rules, rows, face, available] = await Promise.all([
      this.rulesFor(e.orgUnitId),
      this.db.staffPunch.findMany({
        where: { employeeId: e.id, workDate: { gte: toDate(addDays(today, -6)), lte: toDate(today) } },
        orderBy: { serverAt: 'asc' },
      }),
      this.faceState(e),
      this.faces.available(),
    ]);
    const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((date) => ({
      date,
      ...summarizeStaffDay(rows.filter((r) => fromDate(r.workDate) === date).map(asPunch), date < today),
    }));
    return {
      linked: true as const,
      fullName: a.user.fullName,
      today: days[6]!,
      week: days,
      ...rules,
      face,
      faceAvailable: available,
    };
  }

  /** Ảnh chụp lúc chấm: cùng dạng khóa với ảnh chấm công, gắn với người tải. */
  async upload(a: AuthContext, img: Image) {
    const month = workDateOf(this.clock.now()).slice(0, 7);
    const key = `attendance/${month}/${a.user.id}/${randomBytes(12).toString('base64url')}.${img.ext}`;
    await this.save(key, img);
    return { photoKey: key };
  }

  /** Kho ảnh (S3) không tới được thì báo rõ, không trả lỗi 500 trống. */
  private async save(key: string, img: Image) {
    try {
      await this.storage.put(key, img.buf, img.contentType);
    } catch (e) {
      new Logger('StaffAttendance').error(`storage put failed: ${(e as Error).message}`);
      reject(
        'storage_unavailable',
        'Máy chủ chưa lưu được ảnh (lỗi kết nối kho ảnh). Thử lại sau ít phút.',
        503,
      );
    }
  }

  async scan(a: AuthContext, img: Image) {
    const e = await this.myEmployee(a);
    if (!e || e.status !== 'active') reject('not_linked', 'Tài khoản chưa gắn với hồ sơ nhân viên', 403);
    return this.faces.scanOwn(e.id, img.buf);
  }

  async punch(a: AuthContext, input: StaffPunchInput) {
    const dup = await this.db.staffPunch.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (dup) {
      if (dup.actorUserId !== a.user.id)
        reject('idempotency_conflict', 'Khóa idempotency đã dùng bởi người khác', 409);
      return { ...asPunch(dup), duplicate: true };
    }
    const e = await this.requireEmployee(a);
    const now = this.clock.now();
    const workDate = workDateOf(now);
    const rules = await this.rulesFor(e.orgUnitId);
    const flags = staffTimeFlags(input.kind, now, workDate, rules);

    let faceScore: number | null = null;
    if (input.photoKey) {
      if (!photoKeyBelongsTo(input.photoKey, a.user.id) || !(await this.storage.exists(input.photoKey)))
        reject('photo_invalid', 'Ảnh không tồn tại hoặc không phải do bạn tải lên');
    }
    if (rules.method === 'face') {
      if (!input.photoKey) reject('photo_required', 'Cần chụp ảnh khuôn mặt để chấm công');
      // Chưa được duyệt ảnh mẫu hoặc dịch vụ lỗi: vẫn chấm, gắn cờ để hậu kiểm.
      const v = await this.faces.verify(e.id, input.photoKey);
      if (!v) flags.push('face_unverified');
      else {
        faceScore = v.score;
        if (v.verdict !== 'match') {
          const flag = v.verdict === 'gray' ? 'face_gray' : 'face_mismatch';
          const policy = await this.faces.policy();
          if ((v.verdict === 'gray' ? policy.gray : policy.mismatch) === 'block')
            reject('face_rejected', 'Khuôn mặt chưa khớp. Chụp lại.');
          flags.push(flag);
        }
      }
    }

    let distanceM: number | null = null;
    if (input.lat === undefined || input.lng === undefined) flags.push('no_gps');
    else if (rules.workplace) {
      distanceM = Math.round(distanceMeters({ lat: input.lat, lng: input.lng }, rules.workplace));
      if (distanceM > rules.radiusM) flags.push('out_of_range');
    }
    // Đơn vị không cho chấm ngoài vị trí: thiếu GPS cũng chặn, nếu không thì tắt GPS là vượt được.
    if (rules.workplace && !rules.allowOutside) {
      if (distanceM === null)
        reject('location_required', 'Cần cho phép vị trí mới chấm công được. Bật vị trí rồi thử lại.', 422);
      if (distanceM > rules.radiusM)
        reject(
          'out_of_range_blocked',
          `Bạn đang cách nơi làm việc ${(distanceM / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km, ngoài cự ly cho phép nên không chấm được.`,
          422,
        );
    }

    const row = await this.db.$transaction(async (tx) => {
      // Khóa dòng nhân viên để hai lượt "vào" gửi cùng lúc không cùng được ghi.
      await tx.$queryRaw`SELECT id FROM employees WHERE id = ${e.id} FOR UPDATE`;
      if (input.kind === 'in') {
        const had = await tx.staffPunch.findFirst({
          where: { employeeId: e.id, workDate: toDate(workDate), kind: 'in' },
          select: { id: true },
        });
        if (had) reject('already_in', 'Hôm nay bạn đã chấm vào rồi', 409);
      }
      return tx.staffPunch.create({
        data: {
          employeeId: e.id,
          actorUserId: a.user.id,
          kind: input.kind,
          method: rules.method,
          serverAt: now,
          workDate: toDate(workDate),
          lat: input.lat,
          lng: input.lng,
          gpsAccuracyM: input.gpsAccuracyM,
          distanceM,
          radiusM: rules.radiusM,
          photoKey: input.photoKey,
          faceScore,
          flags,
          idempotencyKey: input.idempotencyKey,
        },
      });
    });
    await this.notifyOddPunch(a.user.fullName, row, flags);
    return { ...asPunch(row), duplicate: false };
  }

  // ---- Ảnh khuôn mặt tự đăng ký ----

  /** Một ảnh của một góc. Góc thẳng mở lượt đăng ký mới (bỏ ảnh đang chờ cũ), các góc sau thêm vào lượt đó. */
  async requestFace(a: AuthContext, img: Image, angle: EnrollAngle = 'front') {
    const e = await this.requireEmployee(a);
    if (e.faceStatus === 'disabled')
      reject('face_disabled', 'Nhận diện khuôn mặt của bạn đang tắt. Liên hệ Hành chính.');
    const faces = await this.faces.embed(img.buf);
    const problems = enrollmentProblems(faces, angle);
    if (problems.length) reject('face_quality', problems.join(' '));
    const main = faces[0]!;
    const pending = { employeeId: e.id, status: 'pending' };
    if (angle !== 'front') {
      const have = await this.db.staffFaceRequest.count({ where: pending });
      if (!have) reject('face_front_first', 'Chụp ảnh nhìn thẳng trước');
      if (have >= FACE_MAX_SAMPLES) reject('face_max', `Đã đủ ${FACE_MAX_SAMPLES} ảnh`);
    }
    const key = `people/${e.id}/faces/${randomBytes(9).toString('base64url')}.${img.ext}`;
    await this.save(key, img);
    if (angle === 'front') await this.db.staffFaceRequest.deleteMany({ where: pending });
    await this.db.staffFaceRequest.create({
      data: {
        employeeId: e.id,
        photoKey: key,
        embeddingEnc: encryptField(JSON.stringify(main.embedding), loadEncryptionKey()),
        modelVersion: process.env.FACE_MODEL ?? 'buffalo_s',
        quality: main.quality.blur,
        createdAt: this.clock.now(),
      },
    });
    return { face: 'pending' as const };
  }

  /** Ảnh khuôn mặt của chính mình: bộ đang dùng và bộ đang chờ duyệt. */
  async myFace(a: AuthContext) {
    const e = await this.requireEmployee(a);
    const [samples, pending, last] = await Promise.all([
      this.db.faceTemplate.findMany({
        where: { employeeId: e.id, disabledAt: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, refPhotoKey: true },
      }),
      this.db.staffFaceRequest.findMany({
        where: { employeeId: e.id, status: 'pending' },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
      }),
      this.db.staffFaceRequest.findFirst({
        where: { employeeId: e.id },
        orderBy: { createdAt: 'desc' },
        select: { status: true },
      }),
    ]);
    return {
      status: e.faceStatus,
      samples: samples.filter((s) => s.refPhotoKey).map((s) => s.id),
      pending: pending.map((p) => p.id),
      rejected: last?.status === 'rejected',
    };
  }

  async myFacePhoto(a: AuthContext, id: string) {
    const e = await this.requireEmployee(a);
    const tpl = await this.db.faceTemplate.findFirst({
      where: { id, employeeId: e.id, disabledAt: null },
      select: { refPhotoKey: true },
    });
    if (tpl) return this.image(tpl.refPhotoKey);
    const r = await this.db.staffFaceRequest.findFirst({
      where: { id, employeeId: e.id, status: 'pending' },
      select: { photoKey: true },
    });
    return this.image(r?.photoKey ?? null);
  }

  async cancelFace(a: AuthContext) {
    const e = await this.requireEmployee(a);
    await this.db.staffFaceRequest.deleteMany({ where: { employeeId: e.id, status: 'pending' } });
    return { ok: true };
  }

  private inUnits(a: AuthContext) {
    return { orgUnitId: { in: [...a.scope.unitIds] } };
  }

  async faceRequests(a: AuthContext) {
    const rows = await this.db.staffFaceRequest.findMany({
      where: { status: 'pending', employee: this.inUnits(a) },
      include: {
        employee: {
          select: {
            code: true,
            staffNo: true,
            faceStatus: true,
            orgUnit: { select: { name: true } },
            person: { select: { fullName: true, photoKey: true } },
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 1000,
    });
    // Một người một mục; mục mang id của ảnh đầu (nhìn thẳng).
    const byEmployee = new Map<string, typeof rows>();
    for (const r of rows) byEmployee.set(r.employeeId, [...(byEmployee.get(r.employeeId) ?? []), r]);
    return {
      items: [...byEmployee.values()].map((g) => {
        const r = g[0]!;
        return {
          id: r.id,
          photoIds: g.map((x) => x.id),
          fullName: r.employee.person.fullName,
          staffNo: r.employee.staffNo,
          unit: r.employee.orgUnit.name,
          hasProfilePhoto: Boolean(r.employee.person.photoKey),
          replaces: r.employee.faceStatus === 'enrolled',
          createdAt: r.createdAt.toISOString(),
        };
      }),
    };
  }

  private async pendingRequest(a: AuthContext, id: string) {
    return found(
      await this.db.staffFaceRequest.findFirst({
        where: { id, employee: this.inUnits(a) },
        include: { employee: { select: { person: { select: { photoKey: true, id: true } } } } },
      }),
    );
  }

  private async image(key: string | null) {
    const f = key ? await this.storage.get(key) : null;
    if (!f) throw new NotFoundException();
    return f;
  }

  /** `profile` = ảnh hồ sơ hiện có, để so với ảnh vừa gửi. */
  async faceRequestPhoto(a: AuthContext, id: string, profile: boolean) {
    const r = await this.pendingRequest(a, id);
    return this.image(profile ? r.employee.person.photoKey : r.photoKey);
  }

  async decideFace(a: AuthContext, id: string, approve: boolean, ip?: string) {
    const r = await this.pendingRequest(a, id);
    if (r.status !== 'pending') reject('face_decided', 'Ảnh này đã được xử lý', 409);
    const me = await this.myEmployee(a);
    if (me?.id === r.employeeId) reject('face_self', 'Không tự duyệt ảnh của chính mình', 403);
    const now = this.clock.now();
    await this.db.$transaction(async (tx) => {
      // Quyết định áp cho mọi góc đang chờ của người này.
      const group = await tx.staffFaceRequest.findMany({
        where: { employeeId: r.employeeId, status: 'pending' },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const n = await tx.staffFaceRequest.updateMany({
        where: { id: { in: group.map((g) => g.id) }, status: 'pending' },
        data: { status: approve ? 'approved' : 'rejected', decidedAt: now, decidedBy: a.user.id },
      });
      if (!n.count) reject('face_decided', 'Ảnh này đã được xử lý', 409);
      if (!approve) return;
      // Bộ mới thay bộ đang dùng.
      await tx.faceTemplate.updateMany({
        where: { employeeId: r.employeeId, disabledAt: null },
        data: { disabledAt: now },
      });
      for (const g of group.slice(0, FACE_MAX_SAMPLES)) {
        // Kiểm tra vector giải mã được trước khi đưa vào so khớp.
        decryptField(g.embeddingEnc, loadEncryptionKey());
        await tx.faceTemplate.create({
          data: {
            employeeId: g.employeeId,
            embeddingEnc: g.embeddingEnc,
            modelVersion: g.modelVersion,
            quality: g.quality,
            refPhotoKey: g.photoKey,
            enrolledBy: a.user.id,
          },
        });
      }
      await tx.employee.update({ where: { id: r.employeeId }, data: { faceStatus: 'enrolled' } });
      if (!r.employee.person.photoKey)
        await tx.person.update({ where: { id: r.employee.person.id }, data: { photoKey: r.photoKey } });
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: approve ? 'employee.face_approve' : 'employee.face_reject',
      entity: 'employee',
      entityId: r.employeeId,
      before: null,
      after: { requestId: id },
      ip,
    });
    const recheck = approve ? await this.recheck(a, { employeeId: r.employeeId }, ip) : null;
    return { ok: true, recheck };
  }

  /** Đối chiếu lại lượt chấm cũ của những người trong phạm vi (dùng cho người đã được duyệt từ trước). */
  async recheckAll(a: AuthContext, ip?: string) {
    return this.recheck(a, { employee: { ...this.inUnits(a), faceStatus: 'enrolled' } }, ip);
  }

  /**
   * Lượt chấm trước khi có ảnh được duyệt mang cờ `face_unverified`. So ảnh đã lưu của lượt đó với mẫu hiện tại:
   * khớp thì gỡ cờ và ghi điểm khớp, không khớp thì giữ nguyên. Giờ, vị trí và ảnh không đổi; có nhật ký.
   */
  private async recheck(a: AuthContext, where: object, ip?: string) {
    const since = toDate(addDays(workDateOf(this.clock.now()), -62));
    const rows = await this.db.staffPunch.findMany({
      where: { ...where, workDate: { gte: since } },
      orderBy: { serverAt: 'desc' },
      take: 5000,
    });
    const cleared = new Map<string, string[]>();
    let noPhoto = 0;
    let unmatched = 0;
    for (const p of rows) {
      const flags = Array.isArray(p.flags) ? (p.flags as string[]) : [];
      if (!flags.includes('face_unverified')) continue;
      if (!p.photoKey) {
        noPhoto++;
        continue;
      }
      const v = await this.faces.verify(p.employeeId, p.photoKey);
      if (v?.verdict !== 'match') {
        unmatched++;
        continue;
      }
      await this.db.staffPunch.update({
        where: { id: p.id },
        data: { faceScore: v.score, flags: flags.filter((f) => f !== 'face_unverified') },
      });
      cleared.set(p.employeeId, [...(cleared.get(p.employeeId) ?? []), p.id]);
    }
    for (const [employeeId, punchIds] of cleared)
      await this.audit.append({
        actorUserId: a.user.id,
        action: 'staff_punch.face_recheck',
        entity: 'employee',
        entityId: employeeId,
        before: { flag: 'face_unverified', punchIds },
        after: { flag: null },
        ip,
      });
    return { cleared: [...cleared.values()].reduce((n, x) => n + x.length, 0), unmatched, noPhoto };
  }

  // ---- Nhật ký cho quản lý ----

  /** Công theo người và ngày trong khoảng, chỉ nhân viên thuộc đơn vị mình quản lý. */
  async log(a: AuthContext, from: string, to: string) {
    if (to < from || addDays(from, 62) < to) reject('bad_range', 'Chọn khoảng tối đa 62 ngày');
    const rows = await this.db.staffPunch.findMany({
      where: { workDate: { gte: toDate(from), lte: toDate(to) }, employee: this.inUnits(a) },
      include: {
        employee: {
          select: {
            staffNo: true,
            orgUnit: { select: { name: true } },
            person: { select: { fullName: true } },
          },
        },
      },
      orderBy: [{ workDate: 'desc' }, { serverAt: 'asc' }],
    });
    const today = workDateOf(this.clock.now());
    const groups = new Map<string, typeof rows>();
    for (const r of rows) {
      const k = `${fromDate(r.workDate)}|${r.employeeId}`;
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    return {
      items: [...groups.values()].map((g) => {
        const head = g[0]!;
        const date = fromDate(head.workDate)!;
        return {
          employeeId: head.employeeId,
          fullName: head.employee.person.fullName,
          staffNo: head.employee.staffNo,
          unit: head.employee.orgUnit.name,
          date,
          ...summarizeStaffDay(g.map(asPunch), date < today),
        };
      }),
    };
  }

  /** Vị trí của một lượt chấm, nơi làm việc để so sánh và tên địa điểm theo Google (nếu dùng được). */
  async punchLocation(a: AuthContext, id: string) {
    const r = found(
      await this.db.staffPunch.findFirst({
        where: { id, employee: this.inUnits(a) },
        include: { employee: { select: { orgUnitId: true } } },
      }),
    );
    const pos = r.lat !== null && r.lng !== null ? { lat: Number(r.lat), lng: Number(r.lng) } : null;
    const place = await this.workplaceOf(r.employee.orgUnitId);
    let placeName: string | null = null;
    let placeNote: string | null = null;
    if (pos) {
      if (!this.places.enabled) placeNote = 'Chưa cấu hình GOOGLE_MAPS_API_KEY nên chưa có tên địa điểm.';
      else
        try {
          placeName = await this.places.reverse(pos.lat, pos.lng);
        } catch (e) {
          placeNote = e instanceof PlacesError ? e.message : 'Không gọi được Google để lấy tên địa điểm.';
        }
    }
    return {
      position: pos,
      gpsAccuracyM: r.gpsAccuracyM,
      distanceM: r.distanceM,
      radiusM: r.radiusM,
      placeName,
      placeNote,
      workplace: place
        ? { name: place.unitName, address: place.address, lat: Number(place.lat), lng: Number(place.lng) }
        : null,
    };
  }

  async punchPhoto(a: AuthContext, id: string) {
    const r = found(
      await this.db.staffPunch.findFirst({
        where: { id, employee: this.inUnits(a) },
        select: { photoKey: true },
      }),
    );
    return this.image(r.photoKey);
  }
}
