export type Check = { ok: true } | { ok: false; error: string; code?: string };

export function checkMinLen(s: string, n: number, error: string): Check {
  return s.trim().length >= n ? { ok: true } : { ok: false, error };
}
