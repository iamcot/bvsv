import { describe, expect, it } from 'vitest';
import { chainHash, findBrokenLink, GENESIS_HASH, type StoredAudit } from './chain.js';

const mk = (n: number): StoredAudit[] => {
  const rows: StoredAudit[] = [];
  let prev = GENESIS_HASH;
  for (let i = 1; i <= n; i++) {
    const f = {
      at: new Date(2026, 11, 10, 8, 0, i),
      actorUserId: 'u',
      action: 'x',
      entity: 'e',
      entityId: String(i),
      before: { b: 1, a: 2 },
      after: null,
      ip: null,
      deviceId: null,
    };
    const hash = chainHash(prev, f);
    rows.push({ ...f, id: BigInt(i), prevHash: prev, hash });
    prev = hash;
  }
  return rows;
};

describe('audit hash chain', () => {
  it('accepts an intact chain', () => expect(findBrokenLink(mk(5))).toBeNull());
  it('flags an edited row', () => {
    const rows = mk(5);
    (rows[2] as StoredAudit).entityId = 'tampered';
    expect(findBrokenLink(rows)).toBe(3n);
  });
  it('flags a deleted row', () => {
    const rows = mk(5);
    rows.splice(1, 1);
    expect(findBrokenLink(rows)).toBe(3n);
  });
  it('is independent of JSON key order', () => {
    const rows = mk(1);
    (rows[0] as StoredAudit).before = { a: 2, b: 1 };
    expect(findBrokenLink(rows)).toBeNull();
  });
});
