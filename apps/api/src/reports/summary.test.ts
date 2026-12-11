import { describe, expect, it } from 'vitest';
import { buildSummary, isoWeekday, type SummaryInput } from './summary.js';

const base = (): SummaryInput => ({
  from: '2026-12-07',
  to: '2026-12-09',
  today: '2026-12-08',
  sites: [
    { id: 's1', code: 'S1', name: 'Mục tiêu 1', branchId: 'cn1' },
    { id: 's2', code: 'S2', name: 'Mục tiêu 2', branchId: 'cn2' },
  ],
  branches: [
    { id: 'cn1', code: 'CN1', name: 'Chi nhánh 1' },
    { id: 'cn2', code: 'CN2', name: 'Chi nhánh 2' },
  ],
  // Thứ Hai 07/12 → Chủ nhật 13/12.
  requirements: [
    {
      siteId: 's1',
      shiftTemplateId: 'a',
      weekdays: [1, 2, 3],
      headcount: 2,
      fromDate: '2026-01-01',
      toDate: null,
    },
    { siteId: 's2', shiftTemplateId: 'a', weekdays: [1], headcount: 1, fromDate: '2026-01-01', toDate: null },
  ],
  days: [],
  pending: [],
  gaps: [],
  dispatches: [],
  staffRequests: [],
});

describe('buildSummary', () => {
  it('weekday helper', () => {
    expect(isoWeekday('2026-12-07')).toBe(1);
    expect(isoWeekday('2026-12-13')).toBe(7);
  });

  it('counts staffing per slot, caps surplus, skips future days', () => {
    const r = buildSummary({
      ...base(),
      days: [
        // s1 Thứ Hai: 3 người có mặt cho định biên 2 → đủ 2, không bù sang ngày khác.
        { siteId: 's1', shiftTemplateId: 'a', workDate: '2026-12-07', status: 'ok', count: 3, workUnits: 3 },
        // s1 Thứ Ba: 1 có mặt, 1 vắng → thiếu.
        {
          siteId: 's1',
          shiftTemplateId: 'a',
          workDate: '2026-12-08',
          status: 'late',
          count: 1,
          workUnits: 1,
        },
        {
          siteId: 's1',
          shiftTemplateId: 'a',
          workDate: '2026-12-08',
          status: 'absent',
          count: 1,
          workUnits: 0,
        },
        // s2 Thứ Hai: nghỉ phép → thiếu.
        {
          siteId: 's2',
          shiftTemplateId: 'a',
          workDate: '2026-12-07',
          status: 'leave',
          count: 1,
          workUnits: 0,
        },
      ],
    });
    // 09/12 là ngày mai: không tính định biên.
    expect(r.totals.required).toBe(5);
    expect(r.totals.filled).toBe(3);
    expect(r.totals.rate).toBe(0.6);
    expect(r.totals.shortSlots).toBe(2);
    expect(r.totals.workUnits).toBe(4);
    expect(r.byDay.map((d) => [d.date, d.required, d.filled])).toEqual([
      ['2026-12-07', 3, 2],
      ['2026-12-08', 2, 1],
      ['2026-12-09', 0, 0],
    ]);
    expect(r.byDay[2]?.rate).toBeNull();
    const cn1 = r.byBranch.find((b) => b.id === 'cn1');
    expect([cn1?.required, cn1?.filled, cn1?.absent, cn1?.late, cn1?.sites]).toEqual([4, 3, 1, 1, 1]);
    // Mục tiêu thiếu nhiều nhất đứng đầu.
    expect(r.bySite[0]?.id).toBe('s2');
  });

  it('does not call a slot short while shifts are still pending', () => {
    const r = buildSummary({
      ...base(),
      pending: [{ siteId: 's1', shiftTemplateId: 'a', workDate: '2026-12-08', count: 2 }],
    });
    const d8 = r.byDay.find((d) => d.date === '2026-12-08');
    expect(d8?.pending).toBe(2);
    expect(d8?.shortSlots).toBe(0);
  });

  it('counts gap alerts, dispatches and staff requests by site and day', () => {
    const r = buildSummary({
      ...base(),
      gaps: [
        { siteId: 's1', workDate: '2026-12-07', gapMinutes: 30 },
        { siteId: 's1', workDate: '2026-12-08', gapMinutes: 15 },
        { siteId: 'other', workDate: '2026-12-08', gapMinutes: 99 },
      ],
      dispatches: [{ siteId: 's2', date: '2026-12-07' }],
      staffRequests: [{ siteId: 's2', date: '2026-12-07' }],
    });
    expect([r.totals.gapAlerts, r.totals.gapMinutes, r.totals.dispatches, r.totals.staffRequests]).toEqual([
      2, 45, 1, 1,
    ]);
    expect(r.byBranch.find((b) => b.id === 'cn2')?.dispatches).toBe(1);
  });
});
