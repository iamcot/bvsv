import { Redis } from 'ioredis';
import { Worker } from 'bullmq';

// Khung worker: khóa công, quét thủng vị trí, leo thang cảnh báo sẽ thêm ở P2-09, P4-01.
const connection = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
});

const worker = new Worker('system', async (job) => ({ ok: true, name: job.name }), { connection });
worker.on('ready', () => console.log('BVSV worker ready'));

async function shutdown(): Promise<void> {
  await worker.close();
  await connection.quit();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
