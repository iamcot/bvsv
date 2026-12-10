// Kiểm tra .env có đủ biến bắt buộc trước khi chạy: `pnpm env:check`.
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');
const required = ['DATABASE_URL', 'REDIS_URL', 'APP_ENCRYPTION_KEY'];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Thiếu biến trong .env: ${missing.join(', ')}`);
  process.exit(1);
}
console.log('.env đủ biến bắt buộc');
