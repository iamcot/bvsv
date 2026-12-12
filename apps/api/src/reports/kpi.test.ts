import { describe, expect, it } from 'vitest';
import { buildKpi } from './kpi.js';
import { buildSummary } from './summary.js';

const summary = buildSummary({
  from: '2026-12-07',
  to: '2026-12-08',
  today: '2026-12-08',
  sites: [
    { id: 's1', code: 'S1', name: 'M1', branchId: 'cn1' },
    { id: 's2', code: 'S2', name: 'M2', branchId: 'cn2' },
  ],
  branches: [
    { id: 'cn1', code: 'CN1', name: 'Chi nhánh 1' },
    { id: 'cn2', code: 'CN2', name: 'Chi nhánh 2' },
  ],
  requirements: [
    {
      siteId: 's1',
      shiftTemplateId: 'a',
      weekdays: [1, 2],
      headcount: 1,
      fromDate: '2026-01-01',
      toDate: null,
    },
  ],
  days: [
    { siteId: 's1', shiftTemplateId: 'a', workDate: '2026-12-07', status: 'ok', count: 1, workUnits: 1 },
  ],
  pending: [],
  gaps: [],
  dispatches: [],
  staffRequests: [],
});

describe('buildKpi', () => {
  it('computes on-time rate per branch and leaves empty branches null', () => {
    const k = buildKpi({
      summary,
      punctuality: [
        { siteId: 's1', status: 'ok', count: 3 },
        { siteId: 's1', status: 'late', count: 1 },
        { siteId: 's1', status: 'absent', count: 5 },
      ],
      incidents: null,
      complaints: null,
    });
    const [c1, c2] = k.branches;
    expect(c1?.onTimeRate).toBe(0.75);
    expect(c1?.staffingRate).toBe(0.5);
    expect(c2?.onTimeRate).toBeNull();
    expect(c2?.staffingRate).toBeNull();
    expect(k.totals.onTimeRate).toBe(0.75);
  });
  it('reports incidents/complaints as null without a source, 0 with an empty source', () => {
    const none = buildKpi({ summary, punctuality: [], incidents: null, complaints: null });
    expect(none.hasIncidentData).toBe(false);
    expect(none.branches[0]?.incidents).toBeNull();
    const empty = buildKpi({
      summary,
      punctuality: [],
      incidents: [{ siteId: 's2', count: 2 }],
      complaints: [],
    });
    expect(empty.branches[1]?.incidents).toBe(2);
    expect(empty.branches[0]?.incidents).toBe(0);
    expect(empty.branches[0]?.complaints).toBe(0);
    expect(empty.totals.incidents).toBe(2);
  });
});
