import type { PrismaClient } from '@bvsv/db';
import { defaultRules, mergeRules, RULES_KEY, type Rules } from '@bvsv/shared';
import type { Tx } from './day.js';

/** Đọc quy tắc hiện hành (đã lưu, nếu có, đè lên mặc định). Dùng được trong transaction hoặc client thường. */
export async function loadRules(db: Tx | PrismaClient): Promise<Rules> {
  const row = await db.setting.findUnique({ where: { key: RULES_KEY } });
  return mergeRules(row?.value, defaultRules(process.env));
}
