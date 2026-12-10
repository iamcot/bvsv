import type { KeyValueStore } from '../api/kv';

/**
 * Hàng đợi gửi lượt chấm khi mất mạng. Mỗi mục giữ `idempotencyKey` cố định nên gửi lại
 * nhiều lần vẫn chỉ ghi một lượt (server trả duplicate). Thứ tự gửi = thứ tự chấm.
 */
export type QueuedPunch = {
  key: string;
  /** Id lượt chấm cục bộ hiển thị trên giao diện. */
  localId: string;
  body: Record<string, unknown>;
  /** Ảnh chờ tải lên (đã chụp lúc offline). */
  photoUri?: string;
  /** Giờ máy lúc chấm (ISO) + đồng hồ đơn điệu, gửi kèm với offline: true. */
  deviceAt: string;
  queuedAt: number;
};

export type FlushResult = {
  sent: string[];
  /** Server từ chối vì lý do nghiệp vụ (hết hạn chấm, đã khóa…): bỏ khỏi hàng đợi để không kẹt. */
  rejected: { localId: string; message: string; code?: string }[];
  /** Còn lại do mất mạng/server lỗi, sẽ thử lại. */
  remaining: number;
};

export type SendOutcome =
  { ok: true } | { ok: false; retry: true } | { ok: false; retry: false; message: string; code?: string };

const KEY = 'bvsv.outbox';

export function createOutbox(store: KeyValueStore) {
  async function load(): Promise<QueuedPunch[]> {
    const raw = await store.get(KEY);
    if (!raw) return [];
    try {
      return JSON.parse(raw) as QueuedPunch[];
    } catch {
      return [];
    }
  }
  const save = (items: QueuedPunch[]) =>
    items.length ? store.set(KEY, JSON.stringify(items)) : store.remove(KEY);
  let flushing: Promise<FlushResult> | null = null;

  return {
    load,
    async add(item: QueuedPunch) {
      const items = await load();
      if (!items.some((i) => i.key === item.key)) await save([...items, item]);
    },
    async count() {
      return (await load()).length;
    },
    /** Gửi lần lượt; dừng ở lỗi mạng đầu tiên để giữ thứ tự. Chạy song song chỉ một lần. */
    flush(send: (item: QueuedPunch) => Promise<SendOutcome>): Promise<FlushResult> {
      flushing ??= (async () => {
        const result: FlushResult = { sent: [], rejected: [], remaining: 0 };
        try {
          let items = await load();
          while (items.length) {
            const head = items[0]!;
            const out = await send(head);
            if (!out.ok && out.retry) break;
            items = items.slice(1);
            await save(items);
            if (out.ok) result.sent.push(head.localId);
            else result.rejected.push({ localId: head.localId, message: out.message, code: out.code });
          }
          result.remaining = items.length;
        } finally {
          flushing = null;
        }
        return result;
      })();
      return flushing;
    },
  };
}
