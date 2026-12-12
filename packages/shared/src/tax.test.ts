import { describe, expect, it } from 'vitest';
import { isTaxCode, toCapitalCase } from './tax.js';

describe('toCapitalCase', () => {
  it('converts all-caps names, keeping legal abbreviations', () => {
    expect(toCapitalCase('NGÂN HÀNG TNHH INDOVINA')).toBe('Ngân Hàng TNHH Indovina');
    expect(toCapitalCase('CÔNG TY CỔ PHẦN BẢO VỆ SAO VÀNG')).toBe('Công Ty Cổ Phần Bảo Vệ Sao Vàng');
    expect(toCapitalCase('NGÂN HÀNG TMCP CÔNG THƯƠNG VIỆT NAM (VIETINBANK)')).toBe(
      'Ngân Hàng TMCP Công Thương Việt Nam (Vietinbank)',
    );
  });
  it('leaves already mixed-case names alone', () => {
    expect(toCapitalCase('Ngân hàng TMCP Công thương Việt Nam')).toBe('Ngân hàng TMCP Công thương Việt Nam');
  });
});

describe('isTaxCode', () => {
  it('accepts 10 or 13 digit codes', () => {
    expect(isTaxCode('0100150619')).toBe(true);
    expect(isTaxCode('0100150619-001')).toBe(true);
    expect(isTaxCode('12345')).toBe(false);
  });
});
