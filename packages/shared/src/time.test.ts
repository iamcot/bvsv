import { describe, expect, it } from 'vitest';
import { workDateOf } from './time.js';

describe('workDateOf', () => {
  it('uses Vietnam time, not UTC', () => {
    // 20:30 UTC on 9 Dec is already 03:30 on 10 Dec in Vietnam
    expect(workDateOf(new Date('2026-12-09T20:30:00Z'))).toBe('2026-12-10');
  });
});
