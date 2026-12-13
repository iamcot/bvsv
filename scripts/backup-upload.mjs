#!/usr/bin/env node
// Đẩy một bản sao lưu (đã có manifest) lên S3-compatible (AWS, Viettel IDC, VNG Cloud, MinIO...).
//
//   node scripts/backup-upload.mjs <tên bản, vd. bvsv-20261212-023000-scheduled>
//   node scripts/backup-upload.mjs --decrypt <file.enc> <file ra>     # giải mã bản đã mã hóa phía client
//
// Cấu hình qua .env (xem docs/ops/sao-luu-s3.md). Không bật (BACKUP_S3_ENABLED != 1) thì thoát êm.
// Lỗi upload KHÔNG làm hỏng bản sao lưu cục bộ: ghi `s3.status = failed` vào manifest + log, thoát mã 0 (trừ lỗi tham số).
import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { open, rm, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAGIC = Buffer.from('BVSVENC1');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

export function s3Config(env = process.env) {
  const on = (v) =>
    ['1', 'true', 'yes', 'on'].includes(
      String(v ?? '')
        .trim()
        .toLowerCase(),
    );
  const pick = (a, b) => (env[a] ? env[a] : (env[b] ?? ''));
  // Mặc định dùng chung bucket/khóa với kho ảnh, ghi vào thư mục con `<S3_PREFIX>backup/`.
  let prefix = (env.BACKUP_S3_PREFIX ?? (env.S3_PREFIX || 'bvsv/').replace(/\/*$/, '/') + 'backup/').replace(
    /^\/+/,
    '',
  );
  if (prefix && !prefix.endsWith('/')) prefix += '/';
  return {
    // Tự bật khi kho ảnh đã dùng S3; BACKUP_S3_ENABLED=0 để tắt, =1 để bật cả khi ảnh ở đĩa.
    enabled: env.BACKUP_S3_ENABLED ? on(env.BACKUP_S3_ENABLED) : env.STORAGE_DRIVER === 's3',
    bucket: pick('BACKUP_S3_BUCKET', 'S3_BUCKET'),
    endpoint: pick('BACKUP_S3_ENDPOINT', 'S3_ENDPOINT'),
    region: pick('BACKUP_S3_REGION', 'S3_REGION') || 'us-east-1',
    accessKeyId: pick('BACKUP_S3_ACCESS_KEY_ID', 'S3_ACCESS_KEY_ID'),
    secretAccessKey: pick('BACKUP_S3_SECRET_ACCESS_KEY', 'S3_SECRET_ACCESS_KEY'),
    prefix,
    keepDays: Number(env.BACKUP_S3_KEEP_DAYS) > 0 ? Number(env.BACKUP_S3_KEEP_DAYS) : 30,
    pathStyle: env.BACKUP_S3_PATH_STYLE === undefined ? true : on(env.BACKUP_S3_PATH_STYLE),
    sse: env.BACKUP_S3_SSE ?? '', // vd. AES256 (mã hóa phía server, nếu nhà cung cấp hỗ trợ)
    passphrase: env.BACKUP_S3_ENCRYPT_PASSPHRASE ?? '', // có giá trị = mã hóa phía client trước khi gửi
  };
}

export function missingConfig(c) {
  const miss = [];
  if (!c.bucket) miss.push('BACKUP_S3_BUCKET');
  if (!c.accessKeyId) miss.push('BACKUP_S3_ACCESS_KEY_ID');
  if (!c.secretAccessKey) miss.push('BACKUP_S3_SECRET_ACCESS_KEY');
  return miss;
}

/** Từ khóa S3 suy ra tên bản sao lưu (bỏ prefix và đuôi). null nếu không phải file của BVSV. */
export function backupNameOfKey(key, prefix) {
  const base = key.startsWith(prefix) ? key.slice(prefix.length) : key;
  const m = /^(bvsv-\d{8}-\d{6}-[a-z0-9-]{1,32})\.(?:sql\.gz|files\.tar\.gz|manifest\.json)(?:\.enc)?$/.exec(
    base,
  );
  return m ? m[1] : null;
}

/**
 * Chọn khóa cần xóa: bản (nhóm theo tên) cũ hơn keepDays, nhưng luôn giữ `keepMin` bản mới nhất.
 * objects: [{ Key, LastModified }].
 */
export function selectExpired(objects, prefix, keepDays, now = new Date(), keepMin = 3) {
  const groups = new Map();
  for (const o of objects) {
    const name = backupNameOfKey(o.Key, prefix);
    if (!name) continue;
    const g = groups.get(name) ?? { name, keys: [], newest: 0 };
    g.keys.push(o.Key);
    g.newest = Math.max(g.newest, new Date(o.LastModified).getTime());
    groups.set(name, g);
  }
  const sorted = [...groups.values()].sort((a, b) => b.name.localeCompare(a.name));
  const cutoff = now.getTime() - keepDays * 86400_000;
  return sorted
    .slice(keepMin)
    .filter((g) => g.newest < cutoff)
    .flatMap((g) => g.keys);
}

const kdf = (pass, salt) =>
  new Promise((res, rej) => scrypt(pass, salt, 32, (e, k) => (e ? rej(e) : res(k))));

/** Mã hóa AES-256-GCM: [MAGIC 8][salt 16][iv 12][ciphertext][tag 16]. */
export async function encryptFile(src, dest, passphrase) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', await kdf(passphrase, salt), iv);
  const out = createWriteStream(dest);
  await new Promise((resolve, reject) => {
    out.on('error', reject);
    out.on('finish', resolve);
    out.write(Buffer.concat([MAGIC, salt, iv]));
    const input = createReadStream(src);
    input.on('error', reject);
    cipher.on('error', reject);
    cipher.on('data', (d) => out.write(d));
    cipher.on('end', () => out.end(cipher.getAuthTag()));
    input.pipe(cipher);
  });
}

export async function decryptFile(src, dest, passphrase) {
  const size = (await stat(src)).size;
  if (size < MAGIC.length + 16 + 12 + 16) throw new Error('File mã hóa quá ngắn');
  const fh = await open(src, 'r');
  let head, tag;
  try {
    head = Buffer.alloc(MAGIC.length + 28);
    await fh.read(head, 0, head.length, 0);
    tag = Buffer.alloc(16);
    await fh.read(tag, 0, 16, size - 16);
  } finally {
    await fh.close();
  }
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Không phải file BVSVENC1');
  const salt = head.subarray(MAGIC.length, MAGIC.length + 16);
  const iv = head.subarray(MAGIC.length + 16);
  const decipher = createDecipheriv('aes-256-gcm', await kdf(passphrase, salt), iv);
  decipher.setAuthTag(tag);
  await new Promise((resolve, reject) => {
    const input = createReadStream(src, { start: head.length, end: size - 17 });
    const out = createWriteStream(dest);
    input.on('error', reject);
    decipher.on('error', (e) => reject(new Error('Sai mật khẩu mã hóa hoặc file hỏng: ' + e.message)));
    out.on('error', reject);
    out.on('finish', resolve);
    input.pipe(decipher).pipe(out);
  });
}

function loadEnvFile() {
  const f = path.join(ROOT, '.env');
  if (!existsSync(f)) return;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

async function upload(name) {
  const c = s3Config();
  const dir = path.resolve(process.env.BACKUP_DIR || path.join(ROOT, 'data', 'backups'));
  const mpath = path.join(dir, `${name}.manifest.json`);
  const manifest = JSON.parse(readFileSync(mpath, 'utf8'));
  const setS3 = (s3) => {
    manifest.s3 = { ...s3, at: new Date().toISOString() };
    writeFileSync(mpath, JSON.stringify(manifest, null, 2) + '\n');
  };
  if (!c.enabled) return console.log('S3 tắt (BACKUP_S3_ENABLED != 1), bỏ qua.');
  const miss = missingConfig(c);
  if (miss.length) {
    const error = 'Thiếu cấu hình S3: ' + miss.join(', ');
    setS3({ status: 'failed', error });
    return console.error('ĐẨY S3 THẤT BẠI: ' + error);
  }
  const temps = [];
  try {
    const require = createRequire(path.join(ROOT, 'apps', 'api', 'package.json'));
    const {
      S3Client,
      PutObjectCommand,
      ListObjectsV2Command,
      DeleteObjectsCommand,
    } = require('@aws-sdk/client-s3');
    const client = new S3Client({
      region: c.region,
      endpoint: c.endpoint || undefined,
      forcePathStyle: c.pathStyle,
      credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
    });
    const encrypted = Boolean(c.passphrase);
    const keys = [];
    // Thứ tự: dữ liệu trước, manifest cuối (manifest có mặt = bản đã đẩy đủ).
    const files = [manifest.dbFile, manifest.filesFile]
      .filter(Boolean)
      .map((f) => path.join(dir, path.basename(f)));
    for (const file of files) {
      let body = file;
      let key = c.prefix + path.basename(file);
      if (encrypted) {
        body = file + '.enc.tmp';
        temps.push(body);
        await encryptFile(file, body, c.passphrase);
        key += '.enc';
      }
      await client.send(
        new PutObjectCommand({
          Bucket: c.bucket,
          Key: key,
          Body: createReadStream(body),
          ContentLength: (await stat(body)).size,
          ContentType: 'application/octet-stream',
          ...(c.sse ? { ServerSideEncryption: c.sse } : {}),
        }),
      );
      keys.push(key);
      console.log('Đã đẩy s3://' + c.bucket + '/' + key);
    }
    const mkey = c.prefix + `${name}.manifest.json` + (encrypted ? '.enc' : '');
    const mbody = Buffer.from(JSON.stringify(manifest, null, 2));
    let mtmp = null;
    if (encrypted) {
      mtmp = path.join(dir, `${name}.manifest.json.tmp`);
      temps.push(mtmp);
      writeFileSync(mtmp, mbody);
      await encryptFile(mtmp, mtmp + '.enc', c.passphrase);
      temps.push(mtmp + '.enc');
    }
    const mdata = encrypted ? readFileSync(mtmp + '.enc') : mbody;
    await client.send(
      new PutObjectCommand({
        Bucket: c.bucket,
        Key: mkey,
        Body: mdata,
        ContentType: encrypted ? 'application/octet-stream' : 'application/json',
        ...(c.sse ? { ServerSideEncryption: c.sse } : {}),
      }),
    );
    keys.push(mkey);
    // Dọn bản cũ trên S3 (lỗi dọn chỉ cảnh báo).
    let warn = null;
    try {
      const objs = [];
      let token;
      do {
        const r = await client.send(
          new ListObjectsV2Command({ Bucket: c.bucket, Prefix: c.prefix, ContinuationToken: token }),
        );
        objs.push(...(r.Contents ?? []));
        token = r.IsTruncated ? r.NextContinuationToken : undefined;
      } while (token);
      const old = selectExpired(objs, c.prefix, c.keepDays);
      for (let i = 0; i < old.length; i += 1000) {
        await client.send(
          new DeleteObjectsCommand({
            Bucket: c.bucket,
            Delete: { Objects: old.slice(i, i + 1000).map((Key) => ({ Key })) },
          }),
        );
      }
      if (old.length) console.log(`Đã xóa ${old.length} file S3 cũ hơn ${c.keepDays} ngày.`);
    } catch (e) {
      warn = 'Đã đẩy xong nhưng dọn bản cũ trên S3 lỗi: ' + e.message;
      console.error(warn);
    }
    setS3({ status: 'ok', bucket: c.bucket, prefix: c.prefix, keys, encrypted, error: warn });
    console.log('ĐẨY S3 OK: ' + keys.length + ' file' + (encrypted ? ' (đã mã hóa phía client)' : ''));
  } catch (e) {
    const error = String(e?.message ?? e).slice(0, 300);
    setS3({ status: 'failed', bucket: c.bucket, prefix: c.prefix, encrypted: Boolean(c.passphrase), error });
    console.error('ĐẨY S3 THẤT BẠI (bản sao lưu cục bộ vẫn nguyên): ' + error);
  } finally {
    for (const t of temps) await rm(t, { force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  loadEnvFile();
  const [a, b, c2] = process.argv.slice(2);
  if (a === '--decrypt') {
    if (!b || !c2 || !process.env.BACKUP_S3_ENCRYPT_PASSPHRASE) {
      console.error(
        'Dùng: BACKUP_S3_ENCRYPT_PASSPHRASE=... node scripts/backup-upload.mjs --decrypt <file.enc> <file ra>',
      );
      process.exit(2);
    }
    await decryptFile(b, c2, process.env.BACKUP_S3_ENCRYPT_PASSPHRASE).catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
    console.log('Đã giải mã -> ' + c2);
  } else if (a && /^bvsv-\d{8}-\d{6}-[a-z0-9-]{1,32}$/.test(a)) {
    await upload(a);
  } else {
    console.error('Dùng: node scripts/backup-upload.mjs <tên bản sao lưu>');
    process.exit(2);
  }
}
