import { describe, expect, it } from 'vitest';
import {
  hhmmToMin,
  levelFromTitle,
  mapPerson,
  mapRoster,
  mapSites,
  vnDate,
  type ApiRosterRow,
  type ApiSite,
} from './mappers';

const site: ApiSite = {
  id: 's1',
  code: 'MT1',
  name: 'NH X',
  address: null,
  isSingleGuard: false,
  orgUnit: { id: 'o', code: 'CN1', name: 'CN HCM' },
};
const row = (over: Partial<ApiRosterRow> = {}): ApiRosterRow => ({
  id: 'r1',
  workDate: '2026-12-10',
  siteId: 's1',
  post: { id: 'p1', name: 'Cổng' },
  shift: { id: 't', code: 'N', name: 'Ngày', startTime: '06:00', endTime: '18:00' },
  employee: { id: 'e1', fullName: 'Nguyễn A' },
  status: 'planned',
  ...over,
});

describe('mappers', () => {
  it('vnDate uses Vietnam day boundary', () => {
    expect(vnDate(Date.parse('2026-12-10T18:30:00Z'))).toBe('2026-12-11');
    expect(vnDate(Date.parse('2026-12-10T16:30:00Z'))).toBe('2026-12-10');
  });
  it('hhmm → minutes', () => expect(hhmmToMin('19:30')).toBe(1170));
  it('maps titles to command levels', () => {
    expect(levelFromTitle('Tổ trưởng bảo vệ')).toBe('Tổ trưởng');
    expect(levelFromTitle('Đội trưởng')).toBe('Đội trưởng');
    expect(levelFromTitle('Chỉ huy mục tiêu')).toBe('Chỉ huy mục tiêu');
    expect(levelFromTitle('Cán bộ nghiệp vụ')).toBe('Cán bộ nghiệp vụ');
    expect(levelFromTitle(null)).toBe('Bảo vệ');
  });
  it('maps sites with shift from roster, posts and single-guard flag', () => {
    const [s] = mapSites(
      [{ ...site, isSingleGuard: true }],
      new Map([['s1', [{ id: 'p1', name: 'Cổng', sort: 1 }]]]),
      [row()],
    );
    expect(s).toMatchObject({ isolated: true, shiftStartMin: 360, shiftEndMin: 1080, branch: 'CN HCM' });
    expect(s!.posts).toEqual([{ id: 'p1', name: 'Cổng', required: 1 }]);
  });
  it('falls back to default shift and a catch-all post', () => {
    const [s] = mapSites([site], new Map(), []);
    expect(s!.shiftStartMin).toBe(420);
    expect(s!.posts).toHaveLength(1);
  });
  it('maps roster, skips cancelled and unknown sites, dedupes people', () => {
    const sites = mapSites([site], new Map(), []);
    const { roster, people } = mapRoster(
      [
        row(),
        row({ id: 'r2', employee: { id: 'e1', fullName: 'Nguyễn A' } }),
        row({ id: 'r3', status: 'cancelled' }),
        row({ id: 'r4', siteId: 'zz' }),
      ],
      sites,
    );
    expect(roster).toHaveLength(2);
    expect(people).toHaveLength(1);
  });
  it('maps people with region and ownership', () => {
    const g = mapPerson(
      {
        id: 'e',
        code: 'BV1',
        name: 'B',
        phone: null,
        title: 'Tổ trưởng',
        status: 'active',
        unit: { code: 'CN1', name: 'CN Hà Nội', region: 'VP đại diện miền Bắc' },
        site: { name: 'NH X', group: null },
      },
      new Set(['NH X']),
    );
    expect(g).toMatchObject({ region: 'Miền Bắc', level: 'Tổ trưởng', manager: 'me', phone: '' });
  });
});

import { mapDispatch } from './mappers';

describe('dispatch mapping', () => {
  const base = {
    id: 'd1',
    employeeId: 'e1',
    fromSiteId: 's9',
    toSiteId: 's1',
    reason: 'Thay người',
    createdAt: '2026-12-10T01:00:00.000Z',
  };
  it('draft is pending confirmation, active is confirmed, cancelled is rejected', () => {
    expect(mapDispatch({ ...base, status: 'draft', canConfirm: true }).status).toBe('draft');
    expect(mapDispatch({ ...base, status: 'active' }).status).toBe('confirmed');
    expect(mapDispatch({ ...base, status: 'cancelled' }).status).toBe('rejected');
  });
  it('uses names from the API and falls back gracefully', () => {
    const d = mapDispatch({
      ...base,
      status: 'draft',
      employee: { id: 'e1', fullName: 'Nguyễn A' },
      fromSite: { id: 's9', code: 'X', name: 'Kho' },
    });
    expect(d).toMatchObject({ guardName: 'Nguyễn A', fromLabel: 'Kho', relation: 'other-manager' });
    expect(mapDispatch({ ...base, status: 'active' }, null, 'B')).toMatchObject({
      guardName: 'B',
      fromLabel: 'Không rõ mục tiêu cũ',
    });
  });
});

import { mapAlert } from './mappers';
import type { Site } from '../types';

describe('alert mapping', () => {
  const sites = [
    {
      id: 's1',
      code: 'MT',
      name: 'NH X',
      address: '',
      region: 'Miền Nam',
      branch: '',
      shiftStartMin: 0,
      shiftEndMin: 0,
      isolated: false,
      posts: [{ id: 'p1', name: 'Bãi xe', required: 1 }],
    },
  ] as Site[];
  const base = {
    id: 'a1',
    kind: 'post_gap',
    siteId: 's1',
    postId: 'p1',
    employeeId: null,
    workDate: '2026-12-10',
    expected: 2,
    actual: 1,
    missing: 1,
    level: 1,
    status: 'open' as const,
    openedAt: '2026-12-10T00:10:00.000Z',
    gapMinutes: 12,
  };
  it('builds a readable post-gap card', () => {
    const a = mapAlert(base, sites)!;
    expect(a.title).toBe('Thủng vị trí Bãi xe');
    expect(a.detail).toContain('thiếu 1/2');
    expect(a).toMatchObject({ severity: 'bad', status: 'open', level: 1 });
  });
  it('maps dismissed/resolved to closed with reason, and drops unknown kinds', () => {
    expect(mapAlert({ ...base, status: 'resolved', resolution: { auto: true } }, sites)).toMatchObject({
      status: 'resolved',
      resolution: 'Tự đóng: đủ người trở lại',
    });
    expect(
      mapAlert({ ...base, status: 'dismissed', resolution: { reason: 'Nhầm' } }, sites)?.resolution,
    ).toBe('Nhầm');
    expect(mapAlert({ ...base, kind: 'abandon_suspect' }, sites)).toBeNull();
  });
});
