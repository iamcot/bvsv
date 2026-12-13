import { describe, expect, it } from 'vitest';
import { backupHealth, isBackupName, type BackupManifest } from './backup.service.js';

const m = (name: string, status: 'ok' | 'failed', finishedAt: string): BackupManifest => ({
  name,
  tag: 'scheduled',
  status,
  startedAt: finishedAt,
  finishedAt,
  durationSec: 5,
  dbFile: `${name}.sql.gz`,
  dbBytes: 100,
  dbSha256: 'x',
  filesFile: null,
  filesBytes: null,
  filesSha256: null,
  mirrored: false,
  error: status === 'ok' ? null : 'mysqldump failed',
});

describe('backup naming and health', () => {
  it('accepts script-generated names only', () => {
    expect(isBackupName('bvsv-20261212-023000-scheduled')).toBe(true);
    expect(isBackupName('bvsv-20261212-023000-pre-update')).toBe(true);
    expect(isBackupName('../etc/passwd')).toBe(false);
    expect(isBackupName('bvsv-20261212-023000-x/../y')).toBe(false);
  });

  it('is bad when there is no successful backup or it is stale', () => {
    const now = new Date('2026-12-12T12:00:00Z');
    expect(backupHealth([], now).level).toBe('bad');
    expect(backupHealth([m('bvsv-20261210-020000-scheduled', 'ok', '2026-12-10T02:00:00Z')], now).level).toBe(
      'bad',
    );
  });

  it('is ok when fresh, warn when the latest run failed but an older one is fresh', () => {
    const now = new Date('2026-12-12T12:00:00Z');
    const ok = m('bvsv-20261212-020000-scheduled', 'ok', '2026-12-12T02:00:00Z');
    expect(backupHealth([ok], now).level).toBe('ok');
    const failed = m('bvsv-20261212-100000-manual', 'failed', '2026-12-12T10:00:00Z');
    const h = backupHealth([failed, ok], now);
    expect(h.level).toBe('warn');
    expect(h.lastOk?.name).toBe(ok.name);
  });
});

describe('backup health with S3', () => {
  it('warns when the latest S3 upload failed but the local backup is fresh', () => {
    const now = new Date('2026-12-12T12:00:00Z');
    const a = m('bvsv-20261212-023000-scheduled', 'ok', '2026-12-12T02:31:00Z');
    a.s3 = { status: 'failed', at: '2026-12-12T02:32:00Z', error: 'AccessDenied' };
    const b = m('bvsv-20261211-023000-scheduled', 'ok', '2026-12-11T02:31:00Z');
    b.s3 = { status: 'ok', at: '2026-12-11T02:32:00Z', error: null };
    const h = backupHealth([a, b], now);
    expect(h.level).toBe('warn');
    expect(h.lastS3?.name).toBe(a.name);
    expect(h.lastS3Ok?.name).toBe(b.name);
  });
});
