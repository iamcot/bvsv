import { Redis } from 'ioredis';
import { Queue, Worker } from 'bullmq';
import { lockDueDays } from '@bvsv/core';
import { createPrismaClient } from '@bvsv/db';

const connection = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
});
const db = createPrismaClient();
const QUEUE = 'system';

const handlers: Record<string, (now: Date) => Promise<unknown>> = {
  'lock-due': (now) => lockDueDays(db, now),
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
const queue = new Queue(QUEUE, { connection });
await queue.upsertJobScheduler('lock-due', { every: 60_000 }, { name: 'lock-due' });

async function shutdown(): Promise<void> {
  await worker.close();
  await queue.close();
  await db.$disconnect();
  await connection.quit();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
