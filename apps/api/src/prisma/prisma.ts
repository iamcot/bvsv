import { createPrismaClient, type PrismaClient } from '@bvsv/db';

let client: PrismaClient | undefined;

/** Client dùng chung, tạo lần đầu khi cần (app/test không cần DB cho đến truy vấn đầu tiên). */
export function getPrisma(): PrismaClient {
  client ??= createPrismaClient();
  return client;
}

export async function closePrisma(): Promise<void> {
  await client?.$disconnect();
  client = undefined;
}
