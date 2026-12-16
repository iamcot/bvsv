import { describe, expect, it } from 'vitest';
import { customerBranchNo } from './site-code.js';

describe('customerBranchNo', () => {
  it('takes the 3-digit suffix after the dash of the customer code', () => {
    expect(customerBranchNo('0100111948-027')).toBe('027');
    expect(customerBranchNo('0100112437-159')).toBe('159');
  });
  it('falls back to 001 when the code has no branch suffix', () => {
    expect(customerBranchNo('0300733752')).toBe('001');
    expect(customerBranchNo('KH-ABC')).toBe('001');
  });
});
