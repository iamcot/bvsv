import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {
  eachDay,
  mergeCompare,
  pct,
  previousRange,
  tableToXlsx,
  totalsOf,
  type TableColumn,
  type TableResult,
} from './report-tables.js';

const cols: TableColumn[] = [
  { key: 'name', label: 'Tên', type: 'text' },
  { key: 'n', label: 'Số', type: 'int', compare: true, sum: true },
];

describe('report tables', () => {
  it('previousRange is the equal-length period right before', () => {
    expect(previousRange('2026-12-08', '2026-12-14')).toEqual({ from: '2026-12-01', to: '2026-12-07' });
    expect(previousRange('2026-12-01', '2026-12-31')).toEqual({ from: '2026-10-31', to: '2026-11-30' });
  });
  it('eachDay gives ISO weekdays', () => {
    expect(eachDay('2026-12-12', '2026-12-14').map((d) => d.weekday)).toEqual([6, 7, 1]);
  });
  it('mergeCompare keeps rows from either period', () => {
    const rows = mergeCompare(
      cols,
      [{ key: 'a', name: 'A', n: 3 }],
      [
        { key: 'a', name: 'A', n: 1 },
        { key: 'b', name: 'B', n: 5 },
      ],
    );
    expect(rows).toEqual([
      { key: 'a', name: 'A', n: 3, nPrev: 1 },
      { key: 'b', name: 'B', n: 0, nPrev: 5 },
    ]);
    expect(totalsOf(cols, rows)).toEqual({ n: 3, nPrev: 6 });
  });
  it('pct handles zero denominator', () => {
    expect(pct(1, 0)).toBeNull();
    expect(pct(1, 3)).toBe(33.3);
  });
  it('exports an xlsx with previous-period columns and a total row', async () => {
    const r: TableResult = {
      type: 't',
      title: 'Thử',
      from: '2026-12-08',
      to: '2026-12-14',
      compare: { from: '2026-12-01', to: '2026-12-07' },
      columns: cols,
      rows: [{ key: 'a', name: 'A', n: 3, nPrev: 1 }],
      totals: { n: 3, nPrev: 1 },
    };
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await tableToXlsx(r)) as unknown as ArrayBuffer);
    const ws = wb.worksheets[0] as ExcelJS.Worksheet;
    const rows: unknown[][] = [];
    ws.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
    expect(rows.at(-3)).toEqual(['Tên', 'Số', 'Số (kỳ trước)']);
    expect(rows.at(-2)).toEqual(['A', 3, 1]);
    expect(rows.at(-1)).toEqual(['Tổng cộng', 3, 1]);
  });
});
