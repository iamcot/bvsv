import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { decryptField, encryptField, loadEncryptionKey } from '@bvsv/db';
import {
  bestScore,
  DEFAULT_FACE_POLICY,
  FACE_POLICY_KEY,
  facePolicySchema,
  identifyOutcome,
  enrollmentProblems,
  FACE_MAX_SAMPLES,
  FACE_THRESHOLDS,
  verdictOf,
  workDateOf,
  type DetectedFace,
  type EnrollAngle,
  type FacePolicy,
  type FaceVerdict,
} from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { STORAGE, type Storage } from '../storage/storage.js';
import { photoKeyBelongsTo } from '../storage/uploads.controller.js';
import { reject } from './attendance.service.js';
import { ShiftOpsService } from './shift-ops.service.js';

const MODEL_VERSION = process.env.FACE_MODEL ?? 'buffalo_s';

const thresholds = () => ({
  accept: Number(process.env.FACE_ACCEPT) || FACE_THRESHOLDS.accept,
  gray: Number(process.env.FACE_GRAY) || FACE_THRESHOLDS.gray,
});

/** Đăng ký / kiểm tra khuôn mặt từng nhân viên. Vector lưu mã hóa; ảnh mẫu lưu qua lớp storage. */
@Injectable()
export class FaceService {
  private healthAt = 0;
  private healthy = false;

  constructor(
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly ops: ShiftOpsService,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}
  private get db() {
    return getPrisma();
  }

  private get url() {
    return process.env.FACE_SERVICE_URL?.replace(/\/$/, '') ?? '';
  }

  async available(): Promise<boolean> {
    if (!this.url) return false;
    if (Date.now() - this.healthAt < 15_000) return this.healthy;
    this.healthAt = Date.now();
    try {
      const r = await fetch(`${this.url}/health`, { signal: AbortSignal.timeout(2000) });
      this.healthy = r.ok;
    } catch {
      this.healthy = false;
    }
    return this.healthy;
  }

  async embed(img: Buffer): Promise<DetectedFace[]> {
    if (!this.url) reject('face_unavailable', 'Chưa cấu hình dịch vụ nhận diện khuôn mặt', 503);
    try {
      const r = await fetch(`${this.url}/embed`, {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream', 'x-face-token': process.env.FACE_TOKEN ?? '' },
        body: new Uint8Array(img),
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) throw new Error(String(r.status));
      return ((await r.json()) as { faces: DetectedFace[] }).faces;
    } catch {
      this.healthy = false;
      reject('face_unavailable', 'Dịch vụ nhận diện khuôn mặt chưa sẵn sàng, thử lại sau', 503);
    }
  }

  private async vectorsOf(employeeIds: string[]): Promise<Map<string, number[][]>> {
    const rows = await this.db.faceTemplate.findMany({
      where: { employeeId: { in: employeeIds }, disabledAt: null, employee: { faceStatus: 'enrolled' } },
      select: { employeeId: true, embeddingEnc: true },
    });
    const key = loadEncryptionKey();
    const m = new Map<string, number[][]>();
    for (const r of rows) {
      const v = JSON.parse(decryptField(r.embeddingEnc, key)) as number[];
      m.set(r.employeeId, [...(m.get(r.employeeId) ?? []), v]);
    }
    return m;
  }

  /** Nhân viên có lịch hoặc biên chế tại mục tiêu quanh hôm nay (nhóm để so khớp 1:N). */
  private async siteEmployeeIds(siteId: string): Promise<{ id: string; fullName: string }[]> {
    const today = workDateOf(this.clock.now());
    const around = [-1, 0, 1].map((o) =>
      toDate(workDateOf(new Date(toDate(today).getTime() + o * 86400_000))),
    );
    const rows = await this.db.employee.findMany({
      where: {
        faceStatus: 'enrolled',
        OR: [
          { roster: { some: { siteId, workDate: { in: around } } } },
          {
            assignments: {
              some: {
                siteId,
                fromDate: { lte: toDate(today) },
                OR: [{ toDate: null }, { toDate: { gte: toDate(today) } }],
              },
            },
          },
        ],
      },
      select: { id: true, person: { select: { fullName: true } } },
    });
    return rows.map((r) => ({ id: r.id, fullName: r.person.fullName }));
  }

  /**
   * Nhóm so khớp 1:N của cán bộ tại một mục tiêu: nhân viên của mục tiêu này (`inSite`) cộng mọi nhân viên đang có lịch,
   * biên chế hoặc được điều động trong các mục tiêu thuộc phạm vi của cán bộ (nhận ra người sang bù ca, người đang
   * được điều động tới). Người ngoài mục tiêu này chỉ để nhận ra, không tự chấm. Quá lớn (> 600 người) thì chỉ
   * dùng nhóm của mục tiêu để giữ tốc độ và độ chính xác.
   */
  private async scopePool(
    a: AuthContext,
    siteId: string,
  ): Promise<{ id: string; fullName: string; inSite: boolean }[]> {
    const base = (await this.siteEmployeeIds(siteId)).map((g) => ({ ...g, inSite: true }));
    const now = this.clock.now();
    const today = toDate(workDateOf(now));
    const around = [-1, 0, 1].map((o) => new Date(today.getTime() + o * 86400_000));
    const sites = [...a.scope.siteIds];
    if (sites.length <= 1) return base;
    const known = new Set(base.map((b) => b.id));
    const rows = await this.db.employee.findMany({
      where: {
        faceStatus: 'enrolled',
        id: { notIn: [...known] },
        OR: [
          { roster: { some: { siteId: { in: sites }, workDate: { in: around } } } },
          {
            assignments: {
              some: {
                siteId: { in: sites },
                fromDate: { lte: today },
                OR: [{ toDate: null }, { toDate: { gte: today } }],
              },
            },
          },
          { dispatches: { some: { toSiteId: { in: sites }, fromAt: { lte: now }, toAt: { gte: now } } } },
        ],
      },
      select: { id: true, person: { select: { fullName: true } } },
      take: 601,
    });
    if (rows.length + base.length > 600) return base;
    return [...base, ...rows.map((r) => ({ id: r.id, fullName: r.person.fullName, inSite: false }))];
  }

  async status(a: AuthContext, siteId: string, employeeId: string) {
    const emp = await this.ops.atSite(a, siteId, employeeId);
    if (!emp) reject('not_at_site', 'Nhân viên không có lịch hoặc biên chế tại mục tiêu này', 404);
    const e = await this.db.employee.findUniqueOrThrow({
      where: { id: employeeId },
      select: {
        faceStatus: true,
        faces: {
          where: { disabledAt: null },
          orderBy: { createdAt: 'asc' },
          select: { id: true, quality: true, createdAt: true },
        },
      },
    });
    return {
      available: await this.available(),
      status: e.faceStatus,
      samples: e.faces,
      max: FACE_MAX_SAMPLES,
      thresholds: thresholds(),
      enrollMode: (await this.policy()).enrollMode,
    };
  }

  async enroll(
    a: AuthContext,
    siteId: string,
    employeeId: string,
    img: { buf: Buffer; ext: string; contentType: string },
    asProfile: boolean,
    ip?: string,
    angle: EnrollAngle = 'front',
  ) {
    const emp = await this.ops.atSite(a, siteId, employeeId);
    if (!emp) reject('not_at_site', 'Nhân viên không có lịch hoặc biên chế tại mục tiêu này', 404);
    const have = await this.db.faceTemplate.count({ where: { employeeId, disabledAt: null } });
    if (have >= FACE_MAX_SAMPLES)
      reject('face_max', `Đã đủ ${FACE_MAX_SAMPLES} ảnh mẫu. Xóa bớt ảnh cũ trước khi thêm.`);
    const faces = await this.embed(img.buf);
    const problems = enrollmentProblems(faces, angle);
    if (problems.length) reject('face_quality', problems.join(' '));
    const main = faces[0] as DetectedFace;

    // Chặn đăng ký nhầm người: ảnh quá giống một nhân viên khác cùng mục tiêu.
    const others = (await this.siteEmployeeIds(siteId)).filter((o) => o.id !== employeeId);
    const vecs = await this.vectorsOf(others.map((o) => o.id));
    const t = thresholds();
    for (const o of others) {
      const s = bestScore(main.embedding, vecs.get(o.id) ?? []);
      if (s >= t.accept)
        reject(
          'face_duplicate',
          `Khuôn mặt này rất giống nhân viên ${o.fullName}. Kiểm tra lại người được chụp.`,
        );
    }

    const key = `people/${employeeId}/faces/${randomBytes(9).toString('base64url')}.${img.ext}`;
    await this.storage.put(key, img.buf, img.contentType);
    const tpl = await this.db.faceTemplate.create({
      data: {
        employeeId,
        embeddingEnc: encryptField(JSON.stringify(main.embedding), loadEncryptionKey()),
        modelVersion: MODEL_VERSION,
        quality: main.quality.blur,
        refPhotoKey: key,
        enrolledBy: a.user.id,
      },
      select: { id: true },
    });
    await this.db.employee.update({ where: { id: employeeId }, data: { faceStatus: 'enrolled' } });
    let profile = false;
    if (asProfile || !emp.person.photoKey) {
      await this.db.person.update({ where: { id: emp.personId }, data: { photoKey: key } });
      profile = true;
    }
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee.face_enroll',
      entity: 'employee',
      entityId: employeeId,
      before: null,
      after: { templateId: tpl.id, siteId, profile, angle },
      ip,
    });
    return { id: tpl.id, count: have + 1, profile };
  }

  async setEnabled(a: AuthContext, siteId: string, employeeId: string, enabled: boolean, ip?: string) {
    const emp = await this.ops.atSite(a, siteId, employeeId);
    if (!emp) reject('not_at_site', 'Nhân viên không có lịch hoặc biên chế tại mục tiêu này', 404);
    const n = await this.db.faceTemplate.count({ where: { employeeId, disabledAt: null } });
    if (enabled && n === 0) reject('face_none', 'Chưa có ảnh mẫu để bật nhận diện');
    await this.db.employee.update({
      where: { id: employeeId },
      data: { faceStatus: enabled ? 'enrolled' : n === 0 ? 'none' : 'disabled' },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: enabled ? 'employee.face_enable' : 'employee.face_disable',
      entity: 'employee',
      entityId: employeeId,
      before: null,
      after: { siteId },
      ip,
    });
    return { enabled };
  }

  /** Xóa một ảnh mẫu (hoặc tất cả khi không truyền `templateId`). */
  async remove(a: AuthContext, siteId: string, employeeId: string, templateId?: string, ip?: string) {
    const emp = await this.ops.atSite(a, siteId, employeeId);
    if (!emp) reject('not_at_site', 'Nhân viên không có lịch hoặc biên chế tại mục tiêu này', 404);
    await this.db.faceTemplate.updateMany({
      where: { employeeId, disabledAt: null, ...(templateId ? { id: templateId } : {}) },
      data: { disabledAt: this.clock.now() },
    });
    const left = await this.db.faceTemplate.count({ where: { employeeId, disabledAt: null } });
    if (left === 0)
      await this.db.employee.update({ where: { id: employeeId }, data: { faceStatus: 'none' } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee.face_remove',
      entity: 'employee',
      entityId: employeeId,
      before: null,
      after: { siteId, templateId: templateId ?? 'all' },
      ip,
    });
    return { count: left };
  }

  /** Thử nhận diện: điểm so với nhân viên này và 3 người giống nhất trong mục tiêu (kiểm tra nhầm lẫn). */
  async test(a: AuthContext, siteId: string, employeeId: string, img: Buffer) {
    const emp = await this.ops.atSite(a, siteId, employeeId);
    if (!emp) reject('not_at_site', 'Nhân viên không có lịch hoặc biên chế tại mục tiêu này', 404);
    const faces = await this.embed(img);
    const main = faces[0];
    if (!main) reject('face_quality', 'Không thấy khuôn mặt trong ảnh.');
    const group = await this.siteEmployeeIds(siteId);
    if (!group.some((g) => g.id === employeeId)) {
      const self = await this.db.employee.findUniqueOrThrow({
        where: { id: employeeId },
        select: { person: { select: { fullName: true } } },
      });
      group.push({ id: employeeId, fullName: self.person.fullName });
    }
    const vecs = await this.vectorsOf(group.map((g) => g.id));
    const t = thresholds();
    const ranked = group
      .map((g) => ({ ...g, score: bestScore(main.embedding, vecs.get(g.id) ?? []) }))
      .filter((g) => g.score > -1)
      .sort((x, y) => y.score - x.score);
    const self = ranked.find((r) => r.id === employeeId);
    return {
      score: self?.score ?? null,
      verdict: self ? verdictOf(self.score, t) : null,
      enrolled: Boolean(self),
      top: ranked.slice(0, 3).map((r) => ({
        employeeId: r.id,
        fullName: r.fullName,
        score: Math.round(r.score * 1000) / 1000,
        verdict: verdictOf(r.score, t),
      })),
      quality: main.quality,
      thresholds: t,
    };
  }

  /** Chính sách khi chấm mặt không đạt (mặc định chỉ gắn cờ, không chặn). */
  async policy(): Promise<FacePolicy> {
    const row = await this.db.setting.findUnique({ where: { key: FACE_POLICY_KEY } });
    const p = facePolicySchema.safeParse(row?.value ?? {});
    return p.success ? p.data : DEFAULT_FACE_POLICY;
  }

  async setPolicy(a: AuthContext, input: unknown, ip?: string): Promise<FacePolicy> {
    const before = await this.policy();
    const value = facePolicySchema.parse(input);
    await this.db.setting.upsert({
      where: { key: FACE_POLICY_KEY },
      create: { key: FACE_POLICY_KEY, value, updatedBy: a.user.id },
      update: { value, updatedBy: a.user.id },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'face.policy_update',
      entity: 'setting',
      entityId: FACE_POLICY_KEY,
      before,
      after: value,
      ip,
    });
    return value;
  }

  /**
   * Nhận diện 1:N: chấm mặt trước, hệ thống tìm ra người. So ảnh đã tải (`photoKey`) với mẫu của mọi nhân viên
   * đang có lịch (kể cả ca đang diễn ra, hôm qua/nay/mai) hoặc biên chế tại mục tiêu.
   * `match` = chọn sẵn người đó cho cán bộ xác nhận một chạm; `gray` = hiện top 3 để chọn; `none` = chọn tay.
   * Không ghi lượt chấm: cán bộ xác nhận rồi mới gọi punch (cùng `photoKey`, vẫn so 1:1 lại và gắn cờ `face_*`).
   */
  async identify(a: AuthContext, siteId: string, photoKey: string) {
    if (!a.scope.siteIds.has(siteId))
      reject('site_out_of_scope', 'Mục tiêu không tồn tại hoặc ngoài phạm vi', 404);
    if (!photoKeyBelongsTo(photoKey, a.user.id)) reject('bad_photo', 'Ảnh không hợp lệ', 400);
    const f = await this.storage.get(photoKey);
    if (!f) reject('bad_photo', 'Không tìm thấy ảnh đã tải', 400);
    const faces = await this.embed(f.data);
    const t = thresholds();
    const main = faces[0];
    if (!main)
      return { result: 'none' as const, reason: 'no_face', candidates: [], thresholds: t, quality: null };
    const group = await this.scopePool(a, siteId);
    const vecs = await this.vectorsOf(group.map((g) => g.id));
    const inSite = new Map(group.map((g) => [g.id, g.inSite]));
    const ranked = group
      .map((g) => ({ employeeId: g.id, score: bestScore(main.embedding, vecs.get(g.id) ?? []) }))
      .filter((g) => g.score > -1);
    const out = identifyOutcome(ranked, t);
    const name = new Map(group.map((g) => [g.id, g.fullName]));
    return {
      result: out.result,
      reason: out.result === 'none' ? (ranked.length ? 'no_match' : 'nobody_enrolled') : null,
      candidates: out.top.map((r) => ({
        employeeId: r.employeeId,
        fullName: name.get(r.employeeId) ?? '',
        inSite: inSite.get(r.employeeId) ?? false,
        score: Math.round(r.score * 1000) / 1000,
        verdict: verdictOf(r.score, t),
      })),
      thresholds: t,
      quality: main.quality,
    };
  }

  /**
   * Quét liên tục: một khung hình có thể có vài người. Mỗi khuôn mặt trả 3 người giống nhất trong nhóm
   * nhân viên của mục tiêu (đã bật nhận diện). Không ghi gì; việc chấm do cán bộ xác nhận rồi gọi API chấm công.
   */
  async match(a: AuthContext, siteId: string, img: Buffer) {
    if (!a.scope.siteIds.has(siteId)) reject('not_at_site', 'Mục tiêu không thuộc phạm vi của bạn', 404);
    const t0 = Date.now();
    const faces = await this.embed(img);
    const group = await this.scopePool(a, siteId);
    const vecs = await this.vectorsOf(group.map((g) => g.id));
    const inSite = new Map(group.map((g) => [g.id, g.inSite]));
    const t = thresholds();
    const autoScore = (await this.policy()).autoScore;
    return {
      ms: Date.now() - t0,
      thresholds: t,
      autoScore,
      faces: faces
        .filter((f) => f.score >= 0.6)
        .map((f) => {
          const ranked = group
            .map((g) => ({ employeeId: g.id, score: bestScore(f.embedding, vecs.get(g.id) ?? []) }))
            .filter((x) => x.score > -1);
          // Cùng luật với `identify`: match / gray / none, và `auto` = đủ chắc để tự chấm (ngưỡng autoScore).
          const out = identifyOutcome(ranked, t);
          const name = new Map(group.map((g) => [g.id, g.fullName]));
          const top = [...ranked]
            .sort((x, y) => y.score - x.score)
            .slice(0, 3)
            .map((x) => ({
              employeeId: x.employeeId,
              fullName: name.get(x.employeeId) ?? '',
              inSite: inSite.get(x.employeeId) ?? false,
              score: Math.round(x.score * 1000) / 1000,
              verdict: verdictOf(x.score, t),
            }));
          return {
            bbox: f.bbox,
            quality: f.quality,
            top,
            result: out.result,
            auto:
              out.result === 'match' &&
              (out.top[0]?.score ?? 0) >= autoScore &&
              Boolean(inSite.get(out.top[0]?.employeeId ?? '')),
          };
        }),
    };
  }

  /** So một khung hình đang quét với mẫu của chính người đó; không lưu ảnh. */
  async scanOwn(
    employeeId: string,
    img: Buffer,
  ): Promise<{ face: boolean; enrolled: boolean; matched: boolean }> {
    const main = (await this.embed(img)).find((f) => f.score >= 0.6);
    const vecs = (await this.vectorsOf([employeeId])).get(employeeId);
    const enrolled = Boolean(vecs?.length);
    const matched = Boolean(
      main && vecs?.length && verdictOf(bestScore(main.embedding, vecs), thresholds()) === 'match',
    );
    return { face: Boolean(main), enrolled, matched };
  }

  /**
   * Dùng khi chấm công bằng khuôn mặt: so ảnh vừa chụp với mẫu của đúng người được chọn.
   * Không có mẫu / đã tắt / dịch vụ lỗi → null (lượt chấm giữ cờ `face_unverified`, không bị chặn).
   */
  async verify(
    employeeId: string,
    photoKey: string,
  ): Promise<{ score: number; verdict: FaceVerdict } | null> {
    try {
      const vecs = (await this.vectorsOf([employeeId])).get(employeeId);
      if (!vecs?.length || !(await this.available())) return null;
      const f = await this.storage.get(photoKey);
      if (!f) return null;
      const main = (await this.embed(f.data))[0];
      if (!main) return { score: 0, verdict: 'mismatch' };
      const score = bestScore(main.embedding, vecs);
      return { score: Math.round(score * 1000) / 1000, verdict: verdictOf(score, thresholds()) };
    } catch {
      return null;
    }
  }
}
