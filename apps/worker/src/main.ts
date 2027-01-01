import { Redis } from 'ioredis';
import { Queue, Worker } from 'bullmq';
import {
  escalateAlerts,
  lockDueDays,
  scanCertificateExpiry,
  scanLaborContractExpiry,
  scanContractExpiry,
  scanOverdueReceivables,
  scanMissingCheckout,
  remindUnconfirmedHandovers,
  remindUnresolvedComplaints,
  scanPostGaps,
  scanReminders,
  scanSecondaryAlerts,
} from '@bvsv/core';
import { createPrismaClient } from '@bvsv/db';

const connection = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
});
const db = createPrismaClient();
const QUEUE = 'system';

const handlers: Record<string, (now: Date) => Promise<unknown>> = {
  'lock-due': (now) => lockDueDays(db, now),
  // Cảnh báo hợp đồng sắp hết hạn 90/60/30 ngày (mỗi mốc một lần, chạy lại không báo trùng).
  'contract-expiry': (now) => scanContractExpiry(db, now),
  // Nhắc khoản phải thu quá hạn 1/30/60/90 ngày (C5), mỗi mốc một lần.
  'receivable-overdue': (now) => scanOverdueReceivables(db, now),
  // Chứng chỉ sắp hết hạn 90/60/30 ngày (D5), cùng cơ chế với hợp đồng.
  'certificate-expiry': (now) => scanCertificateExpiry(db, now),
  // Hợp đồng lao động sắp hết hạn 90/60/30 ngày (D1).
  'labor-contract-expiry': (now) => scanLaborContractExpiry(db, now),
  // Nhắc việc (sinh nhật khách hàng...): đến giờ nhắc thì gửi chuông + push, mỗi lần xảy ra một lần.
  reminders: (now) => scanReminders(db, now),
  // Quét thủng vị trí rồi leo thang theo thứ tự: cảnh báo vừa mở không bị leo thang trong cùng vòng.
  'scan-alerts': async (now) => ({
    gaps: await scanPostGaps(db, now),
    missingOut: await scanMissingCheckout(db, now),
    secondary: await scanSecondaryAlerts(db, now),
    handoverReminders: await remindUnconfirmedHandovers(db, now),
    complaintReminders: await remindUnresolvedComplaints(db, now),
    escalated: await escalateAlerts(db, now),
  }),
};

const worker = new Worker(
  QUEUE,
  async (job) => {
    const handler = handlers[job.name];
    if (!handler) throw new Error(`Unknown job ${job.name}`);
    const result = await handler(new Date());
    return { ok: true, name: job.name, result };
  },
  { connection },
);
worker.on('ready', () => console.log('BVSV worker ready'));
worker.on('failed', (job, err) => console.error(`Job ${job?.name} failed:`, err.message));

// Lịch chạy lặp (idempotent: upsert theo id, chạy lại worker không nhân đôi lịch).
// Chỉ giữ ít lịch sử: BullMQ mặc định giữ mọi lượt đã chạy, mỗi lượt một key Redis, tích tụ vô hạn.
const queue = new Queue(QUEUE, {
  connection,
  defaultJobOptions: { removeOnComplete: { age: 3600, count: 50 }, removeOnFail: { count: 100 } },
});
await queue.upsertJobScheduler('lock-due', { every: 60_000 }, { name: 'lock-due' });
await queue.upsertJobScheduler('scan-alerts', { every: 60_000 }, { name: 'scan-alerts' });
await queue.upsertJobScheduler('reminders', { every: 5 * 60_000 }, { name: 'reminders' });
await queue.upsertJobScheduler('contract-expiry', { every: 6 * 3600_000 }, { name: 'contract-expiry' });
await queue.upsertJobScheduler(
  'labor-contract-expiry',
  { every: 6 * 3600_000 },
  { name: 'labor-contract-expiry' },
);
await queue.upsertJobScheduler('receivable-overdue', { every: 6 * 3600_000 }, { name: 'receivable-overdue' });
await queue.upsertJobScheduler('certificate-expiry', { every: 6 * 3600_000 }, { name: 'certificate-expiry' });

async function shutdown(): Promise<void> {
  await worker.close();
  await queue.close();
  await db.$disconnect();
  await connection.quit();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
