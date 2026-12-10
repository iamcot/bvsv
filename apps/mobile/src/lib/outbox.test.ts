import { describe, expect, it } from 'vitest';
import { memoryStore } from '../api/kv';
import { createOutbox, type QueuedPunch, type SendOutcome } from './outbox';

const item = (n: number): QueuedPunch => ({
  key: `key-${n}-xxxxxxxx`,
  localId: `l${n}`,
  body: { n },
  deviceAt: '2026-12-10T01:00:00Z',
  queuedAt: n,
});

describe('outbox', () => {
  it('persists, dedupes by key and survives reload', async () => {
    const store = memoryStore();
    const a = createOutbox(store);
    await a.add(item(1));
    await a.add(item(1));
    await a.add(item(2));
    expect(await createOutbox(store).count()).toBe(2);
  });

  it('sends in order and clears sent items', async () => {
    const box = createOutbox(memoryStore());
    for (const n of [1, 2, 3]) await box.add(item(n));
    const seen: string[] = [];
    const r = await box.flush(async (i) => (seen.push(i.localId), { ok: true }));
    expect(seen).toEqual(['l1', 'l2', 'l3']);
    expect(r).toMatchObject({ sent: ['l1', 'l2', 'l3'], remaining: 0 });
    expect(await box.count()).toBe(0);
  });

  it('stops at first network error and keeps the rest in order', async () => {
    const box = createOutbox(memoryStore());
    for (const n of [1, 2, 3]) await box.add(item(n));
    const r = await box.flush(async (i): Promise<SendOutcome> =>
      i.localId === 'l2' ? { ok: false, retry: true } : { ok: true },
    );
    expect(r.sent).toEqual(['l1']);
    expect(r.remaining).toBe(2);
    expect((await box.load()).map((x) => x.localId)).toEqual(['l2', 'l3']);
  });

  it('drops business-rejected items and reports them, continuing with the rest', async () => {
    const box = createOutbox(memoryStore());
    for (const n of [1, 2]) await box.add(item(n));
    const r = await box.flush(async (i): Promise<SendOutcome> =>
      i.localId === 'l1' ? { ok: false, retry: false, message: 'Ca đã khóa', code: 'locked' } : { ok: true },
    );
    expect(r.rejected).toEqual([{ localId: 'l1', message: 'Ca đã khóa', code: 'locked' }]);
    expect(r.sent).toEqual(['l2']);
    expect(await box.count()).toBe(0);
  });

  it('runs only one flush at a time', async () => {
    const box = createOutbox(memoryStore());
    await box.add(item(1));
    let calls = 0;
    const slow = async (): Promise<SendOutcome> => (
      calls++,
      await new Promise((r) => setTimeout(r, 20)),
      { ok: true }
    );
    const [a, b] = await Promise.all([box.flush(slow), box.flush(slow)]);
    expect(calls).toBe(1);
    expect(a).toBe(b);
  });
});
