import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { decryptField, loadEncryptionKey } from '@bvsv/db';
import {
  DISPATCH_LETTER_KEY,
  dispatchLetterFilename,
  dispatchLetterModel,
  dispatchLetterSettingsSchema,
  hasPermission,
  mergeDispatchLetterSettings,
  workDateOf,
  type DispatchLetterData,
  type DispatchLetterSettings,
} from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { found, fromDate } from '../common/http.js';
import { maskCode } from '../employees/employees.service.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { STORAGE, type Storage } from '../storage/storage.js';
import { DispatchService } from './dispatch.service.js';
import { renderDispatchLetterPdf } from './letter-pdf.js';

const DEFAULT_LOGO = new URL('../../assets/letter-logo.png', import.meta.url);

/**
 * Lệnh điều động nhân sự theo mẫu công ty: xem trực tuyến (JSON dựng sẵn) và xuất PDF để in, ký, đóng dấu.
 * Lệnh in số CCCD và địa chỉ thường trú đầy đủ ⇒ chỉ người có `people.sensitive.read` thấy bản đầy đủ,
 * người khác thấy bản che; mỗi lần xem/xuất bản đầy đủ ghi access_logs.
 */
@Injectable()
export class DispatchLetterService {
  constructor(
    private readonly audit: AuditService,
    private readonly dispatch: DispatchService,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}
  private get db() {
    return getPrisma();
  }

  async settings(): Promise<DispatchLetterSettings> {
    const row = await this.db.setting.findUnique({ where: { key: DISPATCH_LETTER_KEY } });
    return mergeDispatchLetterSettings(row?.value);
  }

  private async write(a: AuthContext, value: DispatchLetterSettings, ip?: string) {
    const before = await this.settings();
    await this.db.setting.upsert({
      where: { key: DISPATCH_LETTER_KEY },
      create: { key: DISPATCH_LETTER_KEY, value, updatedBy: a.user.id },
      update: { value, updatedBy: a.user.id },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'dispatch_letter.settings',
      entity: 'setting',
      entityId: DISPATCH_LETTER_KEY,
      before,
      after: value,
      ip,
    });
    return value;
  }

  async saveSettings(a: AuthContext, input: Omit<DispatchLetterSettings, 'logoKey'>, ip?: string) {
    const { logoKey } = await this.settings();
    return this.write(a, dispatchLetterSettingsSchema.parse({ ...input, logoKey }), ip);
  }

  async saveLogo(a: AuthContext, img: { buf: Buffer; ext: string; contentType: string }, ip?: string) {
    const key = `branding/letter-logo-${randomBytes(6).toString('base64url')}.${img.ext}`;
    await this.storage.put(key, img.buf, img.contentType);
    return this.write(a, { ...(await this.settings()), logoKey: key }, ip);
  }

  async removeLogo(a: AuthContext, ip?: string) {
    return this.write(a, { ...(await this.settings()), logoKey: null }, ip);
  }

  /** Logo đã tải lên; chưa có thì dùng logo mặc định của hệ thống (assets/letter-logo.png). */
  async logo(): Promise<{ data: Buffer; contentType: string } | null> {
    const k = (await this.settings()).logoKey;
    const f = k ? await this.storage.get(k) : null;
    if (f) return f;
    try {
      return { data: await readFile(DEFAULT_LOGO), contentType: 'image/png' };
    } catch {
      return null;
    }
  }

  /** Dữ liệu lệnh (theo phạm vi điều động) + thông tin phụ cho màn hình xem. */
  async data(a: AuthContext, id: string) {
    const d = found(
      await this.db.dispatch.findFirst({
        where: { AND: [{ id }, this.dispatch.visibleWhere(a)] },
        include: {
          employee: { include: { person: true } },
          replaces: { select: { id: true, person: { select: { fullName: true } } } },
          toSite: { include: { customer: { select: { name: true } } } },
          fromSite: { select: { name: true } },
          rosterEntry: {
            include: { shiftTemplate: { select: { name: true, startTime: true, endTime: true } } },
          },
        },
      }),
      'Không tìm thấy lệnh điều động',
    );
    const sens = hasPermission(a.permissions, 'people.sensitive.read');
    const p = d.employee.person;
    const key = sens ? loadEncryptionKey() : null;
    const site = d.toSite;
    const siteLabel = [site.customer.name, site.name, site.address]
      .map((v) => v?.trim())
      .filter((v, i, arr): v is string => Boolean(v) && arr.indexOf(v) === i)
      .join(' – ');
    const workDate = d.rosterEntry ? fromDate(d.rosterEntry.workDate)! : workDateOf(d.fromAt);
    const tpl = d.rosterEntry?.shiftTemplate ?? null;
    const letter: DispatchLetterData = {
      settings: await this.settings(),
      issuedDate: workDateOf(d.createdAt),
      employee: {
        fullName: p.fullName,
        code: sens ? d.employee.code : maskCode(d.employee.code),
        dob: fromDate(p.dob),
        cccd: key ? decryptField(p.cccdEnc, key) : `${'•'.repeat(8)}${p.cccdLast4}`,
        cccdIssuedAt: fromDate(p.cccdIssuedAt),
        cccdIssuedPlace: p.cccdIssuedPlace,
        permanentAddress:
          key && p.permanentAddressEnc ? decryptField(p.permanentAddressEnc, key) : sens ? null : '(đã ẩn)',
        phone: p.phone,
        education: p.education,
        title: d.employee.title,
        hasPhoto: Boolean(p.photoKey),
      },
      siteLabel,
      replaces: d.replaces?.person.fullName ?? null,
      workDate,
      shiftStart: tpl?.startTime ?? null,
      shiftEnd: tpl?.endTime ?? null,
      reason: d.reason ?? '',
    };
    if (sens) await this.audit.logAccess(a.user.id, 'dispatch', id, 'letter');
    return {
      id: d.id,
      status: d.status,
      full: sens,
      employeeId: d.employeeId,
      replaces: d.replaces ? { id: d.replaces.id, fullName: d.replaces.person.fullName } : null,
      fromSite: d.fromSite?.name ?? null,
      toSite: { id: site.id, name: site.name },
      shiftName: tpl?.name ?? null,
      filename: dispatchLetterFilename(p.fullName, site.name, workDate),
      letter,
      model: dispatchLetterModel(letter),
      photoKey: p.photoKey,
    };
  }

  async pdf(a: AuthContext, id: string) {
    const v = await this.data(a, id);
    if (v.status === 'cancelled') throw new ConflictException('Lệnh đã hủy, không xuất được');
    const [logo, photo] = await Promise.all([
      this.logo(),
      v.photoKey ? this.storage.get(v.photoKey) : Promise.resolve(null),
    ]);
    const pdf = await renderDispatchLetterPdf(v.model, { logo: logo?.data, photo: photo?.data });
    return { pdf, filename: v.filename };
  }

  async photo(a: AuthContext, id: string) {
    const d = found(
      await this.db.dispatch.findFirst({
        where: { AND: [{ id }, this.dispatch.visibleWhere(a)] },
        select: { employee: { select: { person: { select: { photoKey: true } } } } },
      }),
    );
    const k = d.employee.person.photoKey;
    return k ? this.storage.get(k) : null;
  }
}
