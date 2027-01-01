import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from './generated/prisma/client.js';

export interface MysqlConnectionOptions {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

/** Parse mysql://user:pass@host:port/db thành tùy chọn driver. */
export function parseDatabaseUrl(url: string): MysqlConnectionOptions {
  const u = new URL(url);
  if (u.protocol !== 'mysql:' && u.protocol !== 'mariadb:') {
    throw new Error(`DATABASE_URL must start with mysql://, got ${u.protocol}`);
  }
  const database = u.pathname.replace(/^\//, '');
  if (!database) throw new Error('DATABASE_URL is missing the database name');
  return {
    host: u.hostname,
    port: u.port ? Number(u.port) : 3306,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database,
  };
}

/**
 * Sau khi MySQL khởi động lại, caching_sha2_password cần khóa RSA của server cho lần đăng nhập đầu; thiếu thì
 * mọi kết nối mới đều lỗi. Chỉ tự lấy khóa khi DB ở cùng máy: qua mạng thì khóa có thể bị giả mạo.
 */
export function allowKeyRetrieval(host: string): boolean {
  return ['localhost', '127.0.0.1', '[::1]'].includes(host);
}

export function createPrismaClient(url = process.env.DATABASE_URL): PrismaClient {
  if (!url) throw new Error('DATABASE_URL is not set');
  const options = parseDatabaseUrl(url);
  const adapter = new PrismaMariaDb({
    ...options,
    connectionLimit: 10,
    allowPublicKeyRetrieval: allowKeyRetrieval(options.host),
  });
  return new PrismaClient({ adapter });
}
