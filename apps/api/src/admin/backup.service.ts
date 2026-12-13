import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { readdir, readFile, statfs, stat } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';
import { AuditService } from '../audit/audit.service.js';

export interface BackupManifest {
  name: string;
  tag: string;
  status: 'ok' | 'failed';
  startedAt: string;
  finishedAt: string;
  durationSec: number;
  dbFile: string | null;
  dbBytes: number | null;
  dbSha256: string | null;
  filesFile: string | null;
  filesBytes: number | null;
  filesSha256: string | null;
  mirrored: boolean;
  error: string | null;
  /** Kết quả đẩy lên S3 (scripts/backup-upload.mjs); vắng mặt nếu S3 tắt. */
  s3?: BackupS3 | null;
}

export interface BackupS3 {
  status: 'ok' | 'failed';
  at: string;
  bucket?: string;
  prefix?: string;
  keys?: string[];
  encrypted?: boolean;
  error: string | null;
}

/** Lỗi nếu quá ngưỡng này kể từ lần sao lưu thành công cuối: lịch chạy hằng đêm nên 30 giờ là có sự cố. */
export const STALE_HOURS = 30;
const NAME = /^bvsv-\d{8}-\d{6}-[a-z0-9-]{1,32}$/;

export function backupDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.resolve(env.BACKUP_DIR || path.join(rootDir(env), 'data', 'backups'));
}
export function rootDir(env: NodeJS.ProcessEnv): string {
  return path.resolve(env.BVSV_ROOT || path.join(process.cwd(), '..', '..'));
}

export function isBackupName(n: string): boolean {
  return NAME.test(n);
}

/** Đánh giá tình trạng từ danh sách bản sao lưu (mới nhất trước). */
export function backupHealth(items: BackupManifest[], now = new Date()) {
  const lastOk = items.find((i) => i.status === 'ok') ?? null;
  const last = items[0] ?? null;
  const ageHours = lastOk ? (now.getTime() - new Date(lastOk.finishedAt).getTime()) / 3600_000 : null;
  const lastS3 = items.find((i) => i.s3) ?? null;
  const s3Failed = lastS3?.s3?.status === 'failed';
  const level: 'ok' | 'warn' | 'bad' =
    ageHours === null || ageHours > STALE_HOURS
      ? 'bad'
      : last?.status === 'failed' || s3Failed
        ? 'warn'
        : 'ok';
  const lastS3Ok = items.find((i) => i.s3?.status === 'ok') ?? null;
  return { level, ageHours, lastOk, last, lastS3, lastS3Ok };
}

@Injectable()
export class BackupService {
  constructor(private readonly audit: AuditService) {}

  async list(limit = 100): Promise<BackupManifest[]> {
    const dir = backupDir();
    let names: string[];
    try {
      names = (await readdir(dir)).filter((n) => n.endsWith('.manifest.json'));
    } catch {
      return [];
    }
    names.sort().reverse();
    const out: BackupManifest[] = [];
    for (const n of names.slice(0, limit)) {
      try {
        const m = JSON.parse(await readFile(path.join(dir, n), 'utf8')) as BackupManifest;
        if (isBackupName(m.name)) out.push(m);
      } catch {
        /* manifest hỏng: bỏ qua */
      }
    }
    return out;
  }

  async status() {
    const dir = backupDir();
    const items = await this.list(200);
    const h = backupHealth(items);
    let freeBytes: number | null = null;
    try {
      const s = await statfs(dir);
      freeBytes = Number(s.bavail) * Number(s.bsize);
    } catch {
      /* thư mục chưa có */
    }
    return {
      dir,
      running: existsSync(path.join(dir, '.lock')),
      level: h.level,
      ageHours: h.ageHours === null ? null : Math.round(h.ageHours * 10) / 10,
      staleHours: STALE_HOURS,
      lastOk: h.lastOk,
      last: h.last,
      s3: {
        enabled: process.env.BACKUP_S3_ENABLED
          ? ['1', 'true', 'yes', 'on'].includes(process.env.BACKUP_S3_ENABLED.toLowerCase())
          : process.env.STORAGE_DRIVER === 's3',
        keepDays: Number(process.env.BACKUP_S3_KEEP_DAYS) > 0 ? Number(process.env.BACKUP_S3_KEEP_DAYS) : 30,
        encrypted: Boolean(process.env.BACKUP_S3_ENCRYPT_PASSPHRASE),
        bucket: process.env.BACKUP_S3_BUCKET || process.env.S3_BUCKET || null,
        lastAttempt: h.lastS3?.s3 ? { name: h.lastS3.name, ...h.lastS3.s3 } : null,
        lastOk: h.lastS3Ok?.s3 ? { name: h.lastS3Ok.name, ...h.lastS3Ok.s3 } : null,
      },
      freeBytes,
      keepDays: Number(process.env.BACKUP_KEEP_DAYS) > 0 ? Number(process.env.BACKUP_KEEP_DAYS) : 14,
      mirrorDir: process.env.BACKUP_MIRROR_DIR ? true : false,
    };
  }

  /** Chạy scripts/backup.sh nền; trả về ngay. Tiến độ xem qua list/status. */
  async run(actorId: string, ip?: string): Promise<{ started: true }> {
    const dir = backupDir();
    if (existsSync(path.join(dir, '.lock'))) throw new ConflictException('Đang có một lượt sao lưu chạy.');
    const script = path.join(rootDir(process.env), 'scripts', 'backup.sh');
    if (!existsSync(script)) throw new NotFoundException('Không thấy scripts/backup.sh trên máy chủ.');
    const child = spawn('bash', [script, '--tag', 'manual'], {
      cwd: rootDir(process.env),
      env: process.env,
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    await this.audit.append({
      actorUserId: actorId,
      action: 'backup.run',
      entity: 'backup',
      entityId: 'manual',
      ip,
    });
    return { started: true };
  }

  /** Kiểm tra bản sao lưu còn nguyên: băm SHA-256 khớp manifest và file gzip đọc hết không lỗi. */
  async verify(name: string): Promise<{ ok: boolean; problems: string[] }> {
    if (!isBackupName(name)) throw new NotFoundException('Tên bản sao lưu không hợp lệ');
    const dir = backupDir();
    const raw = await readFile(path.join(dir, `${name}.manifest.json`), 'utf8').catch(() => null);
    if (!raw) throw new NotFoundException('Không thấy bản sao lưu');
    const m = JSON.parse(raw) as BackupManifest;
    const problems: string[] = [];
    if (m.status !== 'ok') problems.push('Lượt sao lưu này đã báo lỗi: ' + (m.error ?? 'không rõ'));
    for (const [file, sha] of [
      [m.dbFile, m.dbSha256],
      [m.filesFile, m.filesSha256],
    ] as const) {
      if (!file) continue;
      const p = path.join(dir, path.basename(file));
      if (!(await stat(p).catch(() => null))) {
        problems.push(`Thiếu file ${file}`);
        continue;
      }
      const hash = createHash('sha256');
      try {
        await pipeline(
          createReadStream(p),
          new Writable({
            write(chunk, _enc, cb) {
              hash.update(chunk as Buffer);
              cb();
            },
          }),
        );
        if (sha && hash.digest('hex') !== sha) problems.push(`Sai mã băm ${file}`);
        await pipeline(
          createReadStream(p),
          createGunzip(),
          new Writable({
            write(_c, _e, cb) {
              cb();
            },
          }),
        );
      } catch (e) {
        problems.push(`Không đọc được ${file}: ${(e as Error).message}`);
      }
    }
    return { ok: problems.length === 0, problems };
  }
}
