import { createHash } from 'node:crypto';
import type { PrismaClient } from '@bvsv/db';
import { describeNotice, type NoticeApp, type NoticePayload } from '@bvsv/shared';
import webpush from 'web-push';

/**
 * Web Push (PWA): gửi thông báo tới trình duyệt/điện thoại đã bật. Khóa VAPID lấy từ biến môi trường
 * (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`); thiếu khóa = tắt push, chỉ còn chuông trong ứng dụng.
 */
export interface PushConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function pushConfig(env: NodeJS.ProcessEnv = process.env): PushConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  const subject = env.VAPID_SUBJECT?.trim() || 'mailto:admin@example.com';
  return { publicKey, privateKey, subject };
}

export const endpointHash = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex');

/** Sau bấy nhiêu lần gửi lỗi liên tiếp (không phải 404/410) thì bỏ thiết bị. */
const MAX_FAILS = 10;

export interface PushResult {
  sent: number;
  removed: number;
  failed: number;
}

/** Hàm gửi thật; test thay bằng hàm giả. */
export type PushTransport = (
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  body: string,
  cfg: PushConfig,
) => Promise<void>;

const webPushTransport: PushTransport = async (sub, body, cfg) => {
  await webpush.sendNotification(sub, body, {
    vapidDetails: { subject: cfg.subject, publicKey: cfg.publicKey, privateKey: cfg.privateKey },
    TTL: 6 * 3600,
    urgency: 'high',
    timeout: 8000,
  });
};

let transport: PushTransport = webPushTransport;
/** Chỉ dùng trong test. */
export function setPushTransport(t: PushTransport | null): void {
  transport = t ?? webPushTransport;
}

/**
 * Đẩy một thông báo tới mọi thiết bị đã bật của các người dùng. Nội dung dựng bằng `describeNotice` theo giao diện
 * mà thiết bị đã bật (field/admin). Không ném lỗi: thiết bị hết hạn (404/410) bị xóa, lỗi khác tăng `fail_count`.
 */
export async function sendPush(
  db: PrismaClient,
  userIds: string[],
  payload: NoticePayload,
  cfg: PushConfig | null = pushConfig(),
): Promise<PushResult> {
  const res: PushResult = { sent: 0, removed: 0, failed: 0 };
  if (!cfg || !userIds.length) return res;
  const subs = await db.pushSubscription.findMany({ where: { userId: { in: userIds } } });
  await Promise.all(
    subs.map(async (s) => {
      const text = describeNotice(payload, (s.app === 'admin' ? 'admin' : 'field') as NoticeApp);
      const body = JSON.stringify({
        ...text,
        data: { alertId: payload.alertId, requestId: payload.requestId },
      });
      try {
        await transport({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, cfg);
        res.sent++;
        await db.pushSubscription.update({
          where: { id: s.id },
          data: { failCount: 0, lastOkAt: new Date() },
        });
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410 || s.failCount + 1 >= MAX_FAILS) {
          await db.pushSubscription.deleteMany({ where: { id: s.id } });
          res.removed++;
        } else {
          await db.pushSubscription
            .update({ where: { id: s.id }, data: { failCount: { increment: 1 } } })
            .catch(() => undefined);
          res.failed++;
        }
      }
    }),
  );
  return res;
}
