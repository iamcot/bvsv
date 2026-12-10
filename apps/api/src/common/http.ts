import { ConflictException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';

export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const paged = <T>(items: T[], total: number, q: { page: number; pageSize: number }): Page<T> => ({
  items,
  total,
  page: q.page,
  pageSize: q.pageSize,
});

export const skipTake = (q: { page: number; pageSize: number }) => ({
  skip: (q.page - 1) * q.pageSize,
  take: q.pageSize,
});

/** Ngoài phạm vi và không tồn tại trả cùng 404, để không lộ sự tồn tại của dữ liệu. */
export function found<T>(row: T | null | undefined, what = 'Không tìm thấy'): T {
  if (!row) throw new NotFoundException(what);
  return row;
}

/** Chuyển lỗi trùng khóa Prisma (P2002) thành 409. */
export async function uniq<T>(p: Promise<T>, message: string): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if ((e as { code?: string }).code === 'P2002') throw new ConflictException(message);
    throw e;
  }
}

export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
/** 'YYYY-MM-DD' -> Date UTC 00:00 để ghi cột DATE. */
export const toDate = (s: string): Date => new Date(`${s}T00:00:00.000Z`);
export const fromDate = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);
export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:mm');
