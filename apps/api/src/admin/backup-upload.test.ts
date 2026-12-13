import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Script .mjs ở scripts/ (không thuộc tsconfig), nạp động để tsc không đòi kiểu.
const mod = (await import(path.resolve(__dirname, '../../../../scripts/backup-upload.mjs') as string)) as {
  s3Config: (e: Record<string, string>) => Record<string, unknown>;
  missingConfig: (c: Record<string, unknown>) => string[];
  backupNameOfKey: (k: string, p: string) => string | null;
  selectExpired: (
    o: { Key: string; LastModified: string }[],
    p: string,
    d: number,
    now: Date,
    keep?: number,
  ) => string[];
  encryptFile: (s: string, d: string, p: string) => Promise<void>;
  decryptFile: (s: string, d: string, p: string) => Promise<void>;
};

describe('backup-upload config', () => {
  it('is disabled by default and falls back to S3_* vars', () => {
    expect(mod.s3Config({}).enabled).toBe(false);
    const c = mod.s3Config({ BACKUP_S3_ENABLED: '1', S3_BUCKET: 'b', BACKUP_S3_PREFIX: '/x' });
    expect(c.bucket).toBe('b');
    expect(c.prefix).toBe('x/');
    expect(mod.missingConfig(c)).toEqual(['BACKUP_S3_ACCESS_KEY_ID', 'BACKUP_S3_SECRET_ACCESS_KEY']);
  });

  it('reuses the photo bucket and keys, in a backup/ subfolder, when STORAGE_DRIVER=s3', () => {
    const env = {
      STORAGE_DRIVER: 's3',
      S3_BUCKET: 'b',
      S3_PREFIX: 'bvsv/',
      S3_ACCESS_KEY_ID: 'a',
      S3_SECRET_ACCESS_KEY: 's',
    };
    const c = mod.s3Config(env);
    expect(c.enabled).toBe(true);
    expect(c.prefix).toBe('bvsv/backup/');
    expect(mod.missingConfig(c)).toEqual([]);
    expect(mod.s3Config({ ...env, BACKUP_S3_ENABLED: '0' }).enabled).toBe(false);
  });
});

describe('backup-upload retention', () => {
  const mk = (n: string, day: number) =>
    ['.sql.gz', '.manifest.json'].map((x) => ({
      Key: `p/${n}${x}`,
      LastModified: `2026-11-${String(day).padStart(2, '0')}T02:00:00Z`,
    }));
  it('deletes old groups but keeps the 3 newest and ignores foreign keys', () => {
    const objs = [
      ...mk('bvsv-20261101-020000-scheduled', 1),
      ...mk('bvsv-20261102-020000-scheduled', 2),
      ...mk('bvsv-20261125-020000-scheduled', 25),
      ...mk('bvsv-20261126-020000-scheduled', 26),
      ...mk('bvsv-20261127-020000-scheduled', 27),
      { Key: 'p/other.txt', LastModified: '2020-01-01T00:00:00Z' },
    ];
    const del = mod.selectExpired(objs, 'p/', 14, new Date('2026-12-01T00:00:00Z'));
    expect(del.sort()).toEqual([
      'p/bvsv-20261101-020000-scheduled.manifest.json',
      'p/bvsv-20261101-020000-scheduled.sql.gz',
      'p/bvsv-20261102-020000-scheduled.manifest.json',
      'p/bvsv-20261102-020000-scheduled.sql.gz',
    ]);
    expect(mod.selectExpired(objs, 'p/', 14, new Date('2026-12-01T00:00:00Z'), 5)).toHaveLength(0);
  });
});

describe('backup-upload client-side encryption', () => {
  it('round-trips and rejects a wrong passphrase', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'bvsv-enc-'));
    const src = path.join(dir, 'a.bin');
    writeFileSync(src, Buffer.alloc(300_000, 'xyz'));
    await mod.encryptFile(src, src + '.enc', 'correct horse');
    expect(
      readFileSync(src + '.enc')
        .subarray(0, 8)
        .toString(),
    ).toBe('BVSVENC1');
    await mod.decryptFile(src + '.enc', src + '.out', 'correct horse');
    expect(readFileSync(src + '.out').equals(readFileSync(src))).toBe(true);
    await expect(mod.decryptFile(src + '.enc', src + '.bad', 'wrong')).rejects.toThrow();
  });
});
