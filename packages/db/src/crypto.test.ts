import { describe, expect, it } from 'vitest';
import { decryptField, encryptField, hashIdentifier } from './crypto.js';

const key = Buffer.alloc(32, 7);

describe('field encryption', () => {
  it('round-trips and uses a fresh IV each time', () => {
    const a = encryptField('012345678901', key);
    const b = encryptField('012345678901', key);
    expect(a).not.toBe(b);
    expect(decryptField(a, key)).toBe('012345678901');
  });
  it('fails with the wrong key', () => {
    const c = encryptField('x', key);
    expect(() => decryptField(c, Buffer.alloc(32, 8))).toThrow();
  });
  it('hashes deterministically but differently per key', () => {
    expect(hashIdentifier('1', key)).toBe(hashIdentifier('1', key));
    expect(hashIdentifier('1', key)).not.toBe(hashIdentifier('1', Buffer.alloc(32, 8)));
    expect(hashIdentifier('1', key)).toHaveLength(64);
  });
});
