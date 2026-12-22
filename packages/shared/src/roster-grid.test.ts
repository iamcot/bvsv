import { describe, expect, it } from 'vitest';
import {
  requiredGuards,
  buildRows,
  coverageBySite,
  findViolations,
  groupEntries,
  requiredOn,
  warnAdd,
  type Entry,
  type Post,
  type Req,
  type ShiftT,
} from './roster-grid.js';

const day: ShiftT = {
  id: 's1',
  code: 'N',
  name: 'Ca ngày',
  startTime: '06:00',
  endTime: '18:00',
  isActive: true,
};
const night: ShiftT = {
  id: 's2',
  code: 'D',
  name: 'Ca đêm',
  startTime: '18:00',
  endTime: '06:00',
  isActive: true,
};
const posts: Post[] = [
  { id: 'p1', name: 'Cổng chính', sort: 1 },
  { id: 'p2', name: 'Kho', sort: 2 },
];
const req = (
  postId: string,
  shiftTemplateId: string,
  headcount: number,
  weekdays = [1, 2, 3, 4, 5, 6, 7],
): Req => ({
  id: `${postId}${shiftTemplateId}`,
  postId,
  shiftTemplateId,
  weekdays,
  headcount,
  fromDate: '2026-12-01',
  toDate: null,
});
const entry = (emp: string, d: string, s: ShiftT, post = 'p1'): Entry => ({
  id: `${emp}${d}${s.id}${post}`,
  workDate: d,
  siteId: 'x',
  post: { id: post, name: post },
  shift: s,
  employee: { id: emp, fullName: emp },
  status: 'planned',
});

describe('requiredOn', () => {
  it('follows weekdays and date range', () => {
    const r = [req('p1', 's1', 2, [1, 2, 3, 4, 5])];
    expect(requiredOn(r, 'p1', 's1', '2026-12-14')).toBe(2); // Monday
    expect(requiredOn(r, 'p1', 's1', '2026-12-13')).toBe(0); // Sunday
    expect(requiredOn(r, 'p1', 's1', '2026-11-30')).toBe(0); // before fromDate
    expect(requiredOn(r, 'p1', 's2', '2026-12-14')).toBe(0);
  });
});

describe('buildRows', () => {
  it('makes one row per post x shift from the staffing plan, ordered by post then start time', () => {
    const rows = buildRows(
      posts,
      [req('p2', 's2', 1), req('p1', 's2', 1), req('p1', 's1', 1)],
      [day, night],
      [],
    );
    expect(rows.map((r) => r.key)).toEqual(['p1|s1', 'p1|s2', 'p2|s2']);
  });
  it('keeps rows that have people but no staffing line, and unassigned legacy entries', () => {
    const legacy: Entry = { ...entry('e', '2026-12-14', day), post: null };
    const rows = buildRows(
      posts,
      [req('p1', 's1', 1)],
      [day, night],
      [entry('a', '2026-12-14', night, 'p2'), legacy],
    );
    expect(rows.map((r) => r.key)).toEqual(['p1|s1', 'p2|s2', '_none|s1']);
  });
});

describe('groupEntries', () => {
  it('ignores cancelled entries', () => {
    const c = { ...entry('a', '2026-12-14', day), status: 'cancelled' };
    const g = groupEntries([entry('b', '2026-12-14', day), c]);
    expect(g.get('p1|s1|2026-12-14')?.length).toBe(1);
  });
});

describe('findViolations', () => {
  it('allows one person to hold day + night of the same post the same day (12/24)', () => {
    expect(
      findViolations([entry('a', '2026-12-14', day), entry('a', '2026-12-14', night)], '2026-12-14'),
    ).toEqual([]);
  });
  it('flags day + night at different posts as no rest', () => {
    const v = findViolations(
      [entry('a', '2026-12-14', day, 'p1'), entry('a', '2026-12-14', night, 'p2')],
      '2026-12-14',
    );
    expect(v[0]?.message).toMatch(/dưới 8 giờ/);
  });
  it('flags night then next-day day shift (no rest) and overlapping shifts', () => {
    const nd = findViolations(
      [entry('a', '2026-12-14', night), entry('a', '2026-12-15', day, 'p2')],
      '2026-12-14',
    );
    expect(nd.some((x) => x.workDate === '2026-12-15')).toBe(true);
    const ov = findViolations(
      [entry('a', '2026-12-14', day), entry('a', '2026-12-14', day, 'p2')],
      '2026-12-14',
    );
    expect(ov[0]?.message).toMatch(/Trùng giờ/);
  });
  it('flags seven consecutive working days', () => {
    const e = Array.from({ length: 7 }, (_, i) =>
      entry('a', `2026-12-${String(14 + i).padStart(2, '0')}`, day),
    );
    expect(findViolations(e, '2026-12-14').some((v) => /7 ngày/.test(v.message))).toBe(true);
  });
});

describe('warnAdd', () => {
  it('only reports problems the new shift would cause', () => {
    const mine = [entry('a', '2026-12-14', night)];
    expect(warnAdd(mine, '2026-12-14', { workDate: '2026-12-15', postId: 'p1', shift: day })[0]).toMatch(
      /dưới 8 giờ/,
    );
    expect(warnAdd(mine, '2026-12-14', { workDate: '2026-12-17', postId: 'p1', shift: day })).toEqual([]);
  });
});

describe('coverageBySite', () => {
  it('sums need over posts by weekday and adds assigned counts', () => {
    const r = (postId: string, h: number, weekdays: number[]) => ({
      ...req(postId, 's1', h, weekdays),
      siteId: 'x',
    });
    const m = coverageBySite(
      [r('p1', 1, [1, 2, 3, 4, 5, 6, 7]), r('p2', 2, [1, 2, 3, 4, 5])],
      [{ siteId: 'x', workDate: '2026-12-14', shiftTemplateId: 's1', n: 2 }],
      ['2026-12-13', '2026-12-14'],
    );
    expect(m.x?.['2026-12-14']?.s1).toEqual([3, 2]); // Monday: both posts
    expect(m.x?.['2026-12-13']?.s1).toEqual([1, 0]); // Sunday: only the all-days post
  });
});

describe('requiredGuards', () => {
  const row = (
    weekdays: number[],
    headcount: number,
    fromDate = '2026-12-01',
    toDate: string | null = null,
  ) => ({
    weekdays,
    headcount,
    fromDate,
    toDate,
  });
  const all = [1, 2, 3, 4, 5, 6, 7];

  it('adds the shifts that fall on the same day', () => {
    expect(requiredGuards([row(all, 1), row(all, 1), row([1, 2, 3, 4, 5], 1)], '2026-12-22')).toBe(3);
  });
  it('does not add weekday and weekend rows together', () => {
    expect(requiredGuards([row([1, 2, 3, 4, 5], 2), row([6, 7], 1)], '2026-12-22')).toBe(2);
  });
  it('does not add a row and its later replacement', () => {
    const rows = [row(all, 2, '2026-12-01', '2026-12-31'), row(all, 3, '2027-01-01')];
    expect(requiredGuards(rows, '2026-12-22')).toBe(3);
    expect(requiredGuards([], '2026-12-22')).toBe(0);
  });
});
