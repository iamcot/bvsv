import { describe, expect, it } from 'vitest';
import { mapBoard, pickShift, type ApiBoard, type ApiBoardShift } from './attendance';
import type { Site } from '../types';

const site: Site = {
  id: 's1',
  code: 'MT',
  name: 'NH',
  address: '',
  region: 'Miền Nam',
  branch: 'CN',
  shiftStartMin: 420,
  shiftEndMin: 1140,
  isolated: false,
  posts: [],
};
const shift = (over: Partial<ApiBoardShift> = {}): ApiBoardShift => ({
  workDate: '2026-12-10',
  shift: { id: 't1', code: 'N', name: 'Ngày', startTime: '06:00', endTime: '18:00' },
  windows: { checkinFrom: '', checkinTo: '', checkoutFrom: '', checkoutTo: '', lockAt: '' },
  canCheckIn: true,
  canCheckOut: false,
  locked: false,
  posts: [
    { postId: 'p1', name: 'Cổng', required: 2, rostered: 2, checkedIn: 1, checkedOut: 0, gap: 1 },
    {
      postId: null,
      name: 'Chưa gán vị trí',
      required: null,
      rostered: 1,
      checkedIn: 0,
      checkedOut: 0,
      gap: null,
    },
  ],
  people: [
    {
      rosterEntryId: 'r1',
      employeeId: 'e1',
      fullName: 'A',
      postId: 'p1',
      state: 'in',
      inAt: '2026-12-10T23:00:00.000Z',
      outAt: null,
    },
    {
      rosterEntryId: 'r2',
      employeeId: 'e2',
      fullName: 'B',
      postId: 'p1',
      state: 'not_in',
      inAt: null,
      outAt: null,
    },
    {
      rosterEntryId: 'r3',
      employeeId: 'e3',
      fullName: 'C',
      postId: null,
      state: 'out',
      inAt: '2026-12-10T22:00:00.000Z',
      outAt: '2026-12-10T23:30:00.000Z',
    },
  ],
  ...over,
});
const board = (shifts: ApiBoardShift[]): ApiBoard => ({ serverNow: '2026-12-10T23:10:00.000Z', shifts });

describe('board mapping', () => {
  it('maps headcount, shift times, roster ids and synthesized events', () => {
    const m = mapBoard(board([shift()]), site);
    expect(m.site).toMatchObject({ shiftStartMin: 360, shiftEndMin: 1080 });
    expect(m.site.posts).toEqual([
      { id: 'p1', name: 'Cổng', required: 2 },
      { id: 's1:none', name: 'Chưa gán vị trí', required: 1 },
    ]);
    expect(m.roster.find((r) => r.guardId === 'e3')).toMatchObject({
      postId: 's1:none',
      rosterEntryId: 'r3',
    });
    expect(m.events.map((e) => e.id)).toEqual(['r1:in', 'r3:in', 'r3:out']);
    expect(m.flags).toMatchObject({ canCheckIn: true, shiftId: 't1', hasShift: true });
  });
  it('handles no shift', () => {
    const m = mapBoard(board([]), site);
    expect(m.flags.hasShift).toBe(false);
    expect(m.site).toBe(site);
  });
  it('prefers a shift that is open for punching', () => {
    const a = shift({
      canCheckIn: false,
      shift: { id: 'a', code: 'a', name: 'a', startTime: '18:00', endTime: '06:00' },
    });
    const b = shift({
      canCheckIn: true,
      shift: { id: 'b', code: 'b', name: 'b', startTime: '06:00', endTime: '18:00' },
    });
    expect(pickShift([a, b])?.shift.id).toBe('b');
  });
});
