import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

/** Lớp lưu file: driver `local` cho dev/demo, `s3` (S3-compatible) cho chạy thật. */
export interface Storage {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<{ data: Buffer; contentType: string } | null>;
  exists(key: string): Promise<boolean>;
  /** Xóa file (không báo lỗi nếu không có). Chỉ dùng khi xóa dữ liệu thử. */
  delete(key: string): Promise<void>;
}
export const STORAGE = Symbol('STORAGE');

const TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' };
const typeOf = (key: string): string => TYPES[key.split('.').pop() ?? ''] ?? 'application/octet-stream';

export class LocalStorage implements Storage {
  constructor(private readonly dir: string) {}
  private path(key: string): string {
    const p = normalize(join(this.dir, key));
    if (!p.startsWith(normalize(this.dir))) throw new Error('Invalid storage key');
    return p;
  }
  async put(key: string, data: Buffer): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, data);
  }
  async get(key: string) {
    try {
      return { data: await readFile(this.path(key)), contentType: typeOf(key) };
    } catch {
      return null;
    }
  }
  async exists(key: string): Promise<boolean> {
    return (await this.get(key)) !== null;
  }
  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}

export class S3Storage implements Storage {
  private readonly s3: S3Client;
  constructor(
    private readonly bucket: string,
    private readonly prefix: string,
    opts: { endpoint?: string; region?: string; accessKeyId: string; secretAccessKey: string },
  ) {
    this.s3 = new S3Client({
      region: opts.region ?? 'auto',
      endpoint: opts.endpoint,
      forcePathStyle: Boolean(opts.endpoint),
      credentials: { accessKeyId: opts.accessKeyId, secretAccessKey: opts.secretAccessKey },
    });
  }
  private k = (key: string): string => `${this.prefix}${key}`;
  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: this.k(key), Body: data, ContentType: contentType }),
    );
  }
  async get(key: string) {
    try {
      const r = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: this.k(key) }));
      return {
        data: Buffer.from(
          await (r.Body as { transformToByteArray(): Promise<Uint8Array> }).transformToByteArray(),
        ),
        contentType: r.ContentType ?? typeOf(key),
      };
    } catch {
      return null;
    }
  }
  async exists(key: string): Promise<boolean> {
    try {
      await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key: this.k(key) }));
      return true;
    } catch {
      return false;
    }
  }
  async delete(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: this.k(key) }));
  }
}

export function createStorage(env: NodeJS.ProcessEnv = process.env): Storage {
  if (env.STORAGE_DRIVER === 's3') {
    const need = (k: string): string =>
      env[k] ??
      (() => {
        throw new Error(`${k} is required for STORAGE_DRIVER=s3`);
      })();
    return new S3Storage(need('S3_BUCKET'), env.S3_PREFIX ?? 'bvsv/', {
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      accessKeyId: need('S3_ACCESS_KEY_ID'),
      secretAccessKey: need('S3_SECRET_ACCESS_KEY'),
    });
  }
  return new LocalStorage(env.STORAGE_DIR ?? './data/storage');
}
