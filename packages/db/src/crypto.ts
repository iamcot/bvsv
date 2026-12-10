import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

/** Khóa 32 byte (base64) trong APP_ENCRYPTION_KEY dùng cho cả mã hóa cột và hash tìm kiếm. */
export function loadEncryptionKey(b64 = process.env.APP_ENCRYPTION_KEY): Buffer {
  if (!b64) throw new Error('APP_ENCRYPTION_KEY is not set');
  const key = Buffer.from(b64, 'base64');
  if (key.length !== 32) throw new Error('APP_ENCRYPTION_KEY must be 32 bytes (base64)');
  return key;
}

/** AES-256-GCM, định dạng "v1.<iv>.<tag>.<data>" (base64url). */
export function encryptField(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data]
    .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
    .join('.');
}

export function decryptField(stored: string, key: Buffer): string {
  const [v, iv, tag, data] = stored.split('.');
  if (v !== 'v1' || !iv || !tag || !data) throw new Error('Unsupported ciphertext');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}

/** Hash có khóa (HMAC-SHA256) để tìm và chặn trùng CCCD mà không lưu số thật; không dò ngược được khi thiếu khóa. */
export function hashIdentifier(value: string, key: Buffer): string {
  return createHmac('sha256', key).update(value).digest('hex');
}
