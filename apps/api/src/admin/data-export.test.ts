import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildSheet, day, safeCell, sheetsToXlsx, vnTime } from './data-export.js';

describe('data export helpers', () => {
  it('neutralises spreadsheet formulas coming from data', () => {
    expect(safeCell('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(safeCell('+84 90')).toBe(`'+84 90`);
    expect(safeCell('Bình thường')).toBe('Bình thường');
    expect(safeCell(0)).toBe(0);
    expect(safeCell(undefined)).toBeNull();
  });

  it('formats dates in VN time and plain days', () => {
    expect(day(new Date('2026-12-01T00:00:00Z'))).toBe('2026-12-01');
    expect(vnTime(new Date('2026-12-01T18:30:00Z'))).toBe('2026-12-02 01:30');
    expect(day(null)).toBeNull();
  });

  it('writes a readable workbook', async () => {
    const sheet = buildSheet(
      'Mục tiêu',
      [
        { header: 'Mã', value: (r: { c: string; n: number }) => r.c },
        { header: 'SL', value: (r) => r.n },
      ],
      [{ c: '=1+1', n: 3 }],
    );
    const buf = await sheetsToXlsx([sheet]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet('Mục tiêu')!;
    expect(ws.getRow(1).getCell(1).value).toBe('Mã');
    expect(ws.getRow(2).getCell(1).value).toBe(`'=1+1`);
    expect(ws.getRow(2).getCell(2).value).toBe(3);
  });
});
