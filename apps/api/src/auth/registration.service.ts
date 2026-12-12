import { HttpException, Inject, Injectable } from '@nestjs/common';
import { hashIdentifier, hashPassword, loadEncryptionKey } from '@bvsv/db';
import { notifyEvent, usersWithRoles } from '@bvsv/core';
import { AuditService } from '../audit/audit.service.js';
import { KV, type Kv } from '../common/kv.js';
import { getPrisma } from '../prisma/prisma.js';

const maxPerIp = (): number => Number(process.env.REGISTER_MAX_PER_IP ?? 10);
const maxPerCccd = (): number => Number(process.env.REGISTER_MAX_PER_CCCD ?? 5);
const IP_WINDOW_SEC = 15 * 60;
const CCCD_WINDOW_SEC = 60 * 60;

/** 0912 345 678, +84912345678, 84912345678 → 0912345678. */
export function normalizePhone(raw: string): string {
  const d = raw.replace(/\D/g, '');
  return d.startsWith('84') && d.length === 11 ? `0${d.slice(2)}` : d;
}

const FAIL = {
  code: 'register_failed',
  message: 'Không đăng ký được. Kiểm tra lại số điện thoại, CCCD hoặc liên hệ quản lý.',
};

/**
 * Nhân viên tự đăng ký (F-05): nhập SĐT + CCCD; khớp đúng một nhân viên đang làm chưa có tài khoản thì tạo tài khoản
 * (tên đăng nhập = SĐT, mật khẩu do người đăng ký đặt), gắn nhân viên đó, CHƯA có vai trò: quản lý cấp quyền sau.
 * Mọi lý do thất bại trả cùng một lỗi để không dò được CCCD/SĐT/tài khoản nào đã tồn tại; giới hạn tần suất theo IP và theo CCCD.
 */
@Injectable()
export class RegistrationService {
  constructor(
    @Inject(KV) private readonly kv: Kv,
    private readonly audit: AuditService,
  ) {}

  async register(input: { cccd: string; phone: string; password: string }, ip: string | undefined) {
    const key = loadEncryptionKey();
    const cccdHash = hashIdentifier(input.cccd, key);
    const phone = normalizePhone(input.phone);

    if (
      (await this.kv.incr(`reg:ip:${ip ?? '-'}`, IP_WINDOW_SEC)) > maxPerIp() ||
      (await this.kv.incr(`reg:cccd:${cccdHash}`, CCCD_WINDOW_SEC)) > maxPerCccd()
    )
      throw new HttpException(
        { code: 'too_many_attempts', message: 'Thử quá nhiều lần, vui lòng thử lại sau' },
        429,
      );

    // Băm mật khẩu trước khi tra cứu để thời gian phản hồi không lộ kết quả khớp.
    const passwordHash = await hashPassword(input.password);
    const db = getPrisma();
    const person = await db.person.findUnique({
      where: { cccdHash },
      include: { employees: { where: { status: 'active' }, include: { user: { select: { id: true } } } } },
    });
    const candidates = (person?.employees ?? []).filter((e) => !e.user);
    const ok =
      !!person &&
      normalizePhone(person.phone ?? '') === phone &&
      phone.length >= 9 &&
      candidates.length === 1 &&
      person.employees.length === candidates.length; // đã có tài khoản ở hồ sơ khác của người này: từ chối
    const emp = ok ? candidates[0] : undefined;
    if (!person || !emp || (await db.user.findUnique({ where: { username: phone }, select: { id: true } }))) {
      await this.audit.append({
        actorUserId: null,
        action: 'user.self_register_failed',
        entity: 'user',
        entityId: 'self',
        ip,
      });
      throw new HttpException(FAIL, 400);
    }
    let userId: string;
    try {
      userId = (
        await db.user.create({
          data: { username: phone, fullName: person.fullName, phone, employeeId: emp.id, passwordHash },
        })
      ).id;
    } catch {
      // đăng ký song song cùng nhân viên/SĐT: unique chặn, trả lỗi chung
      await this.audit.append({
        actorUserId: null,
        action: 'user.self_register_failed',
        entity: 'user',
        entityId: 'self',
        ip,
      });
      throw new HttpException(FAIL, 400);
    }
    await this.audit.append({
      actorUserId: userId,
      action: 'user.self_register',
      entity: 'user',
      entityId: userId,
      ip,
      after: { username: phone, employeeId: emp.id },
    });
    await notifyEvent(getPrisma(), [usersWithRoles(getPrisma(), ['admin', 'hr_head'])], userId, {
      event: 'account_pending',
      refId: userId,
      employeeId: emp.id,
      message: `SĐT ${phone}`,
    });
    return { username: phone, message: 'Đăng ký thành công. Tài khoản chờ quản lý cấp quyền.' };
  }
}
