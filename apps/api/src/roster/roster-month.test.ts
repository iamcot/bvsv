import { describe, expect, it } from 'vitest';
import { buildMonthWorkbook, daysOfMonth, parseMonthWorkbook } from './roster-month.js';

describe('roster month workbook', () => {
  it('has the right number of days', () => {
    expect(daysOfMonth('2026-02')).toHaveLength(28);
    expect(daysOfMonth('2028-02')).toHaveLength(29);
    expect(daysOfMonth('2026-12')[30]).toBe('2026-12-31');
  });

  it('round-trips shift codes through build and parse', async () => {
    const buf = await buildMonthWorkbook({
      siteName: 'Mục tiêu A',
      month: '2026-12',
      shifts: [{ code: 'S', name: 'Ca sáng', startTime: '06:00', endTime: '14:00' }],
      rows: [
        { code: 'NV001', fullName: 'Nguyễn Văn A', cells: { '2026-12-03': 'S', '2026-12-04': 'S,D' } },
        { code: 'NV002', fullName: 'Trần B', cells: {} },
      ],
    });
    const { rows, issues } = await parseMonthWorkbook(buf, '2026-12');
    expect(issues).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.code).toBe('NV001');
    expect(rows[0]?.cells.get('2026-12-03')).toEqual(['S']);
    expect(rows[0]?.cells.get('2026-12-04')).toEqual(['S', 'D']);
    expect(rows[1]?.cells.size).toBe(0);
  });

  it('reports a clear issue for a non-xlsx file', async () => {
    const { issues } = await parseMonthWorkbook(Buffer.from('not a workbook'), '2026-12');
    expect(issues[0]?.message).toMatch(/xlsx/);
  });
});
