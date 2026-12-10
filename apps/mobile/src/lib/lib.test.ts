import { describe, expect, it } from 'vitest';
import { ALERTS, CLOCK_BASE, EVENTS, GUARDS, OFFICER, ROSTER, SITES } from '../data/mock';
import { guardState, shiftPhase, siteSummary } from './roster';
import { checkDispatch, checkManual, checkRemote, checkWindow, classifyGuard } from './rules';
import { searchGuards } from './search';
import { normalize } from './text';
import { fmtTime } from './time';

const site = (id: string) => SITES.find((s) => s.id === id)!;
const now = CLOCK_BASE;

describe('text', () => {
  it('normalizes Vietnamese', () => expect(normalize('Nguyễn Đức Anh')).toBe('nguyen duc anh'));
});

describe('time', () => {
  it('formats in Asia/Ho_Chi_Minh regardless of device tz', () => expect(fmtTime(now)).toBe('08:10'));
});

describe('roster', () => {
  it('computes phases for day and night shifts', () => {
    expect(shiftPhase(site('s1'), now)).toBe('running');
    expect(shiftPhase(site('s4'), now)).toBe('before');
    expect(shiftPhase(site('s4'), Date.parse('2026-12-11T02:00:00+07:00'))).toBe('running');
  });

  it('summarizes present/missing for s1', () => {
    const s = siteSummary(site('s1'), ROSTER, EVENTS, now);
    expect(s.required).toBe(4);
    expect(s.present).toBe(3);
    expect(s.missing).toBe(1);
  });

  it('flags late check-ins', () => {
    const entry = ROSTER.filter((r) => r.siteId === 's1')[2]!;
    expect(guardState(site('s1'), entry.guardId, EVENTS, now).state).toBe('late');
  });

  it('shows not-yet-started for night shift', () => {
    const entry = ROSTER.find((r) => r.siteId === 's4')!;
    expect(guardState(site('s4'), entry.guardId, EVENTS, now).state).toBe('waiting');
  });
});

describe('rules', () => {
  it('window: refuses far before shift and after end', () => {
    expect(checkWindow(site('s4'), now).ok).toBe(false);
    expect(checkWindow(site('s1'), now).ok).toBe(true);
    expect(checkWindow(site('s1'), Date.parse('2026-12-10T19:30:00+07:00')).ok).toBe(false);
  });
  it('manual needs reason and quota', () => {
    expect(checkManual('', 0).ok).toBe(false);
    expect(checkManual('Hỏng thẻ QR', 5).ok).toBe(false);
    expect(checkManual('Hỏng thẻ QR', 2).ok).toBe(true);
  });
  it('remote only for isolated sites with note and photo', () => {
    expect(checkRemote(site('s1'), 'gọi xác nhận', true).ok).toBe(false);
    expect(checkRemote(site('s3'), 'gọi xác nhận', false).ok).toBe(false);
    expect(checkRemote(site('s3'), 'gọi xác nhận', true).ok).toBe(true);
  });
  it('classifies dispatch relations', () => {
    const mine = GUARDS.find((x) => x.manager === OFFICER.name)!;
    const other = GUARDS.find((x) => x.manager === 'Lý Hoàng Nam')!;
    const away = GUARDS.find((x) => x.branch === 'CN Bình Dương')!;
    expect(classifyGuard(mine, OFFICER)).toBe('same-manager');
    expect(classifyGuard(other, OFFICER)).toBe('other-manager');
    expect(classifyGuard(away, OFFICER)).toBe('other-branch');
    expect(classifyGuard(null, OFFICER)).toBe('outside-list');
  });
  it('dispatch validation', () => {
    expect(checkDispatch({ guardName: 'A', reason: '', toSiteId: 's1' }).ok).toBe(false);
    expect(checkDispatch({ guardName: 'A', reason: 'Thay người nghỉ', toSiteId: 's1' }).ok).toBe(true);
  });
});

describe('search', () => {
  it('finds without diacritics and filters by level/region', () => {
    expect(searchGuards(GUARDS, { q: 'nguyen' }).length).toBeGreaterThan(0);
    const north = searchGuards(GUARDS, { q: '', region: 'Miền Bắc' });
    expect(north.every((x) => x.region === 'Miền Bắc')).toBe(true);
    const leaders = searchGuards(GUARDS, { q: '', minLevel: 'Đội trưởng' });
    expect(leaders.every((x) => x.level !== 'Bảo vệ' && x.level !== 'Tổ trưởng')).toBe(true);
  });
});

describe('mock sanity', () => {
  it('has alerts', () => expect(ALERTS.length).toBeGreaterThan(0));
});

import { guardByToken, parseQrToken } from './qr';

describe('qr', () => {
  it('parses prefixed and bare tokens, rejects junk', () => {
    expect(parseQrToken('BVSV:BV01012')).toBe('BV01012');
    expect(parseQrToken(' bvsv:BV01012 ')).toBe('BV01012');
    expect(parseQrToken('BV01012')).toBe('BV01012');
    expect(parseQrToken('https://evil.example/?a=b')).toBeNull();
    expect(parseQrToken('')).toBeNull();
  });
  it('finds guard by token case-insensitively', () => {
    expect(guardByToken(GUARDS, 'bv01012')?.code).toBe('BV01012');
    expect(guardByToken(GUARDS, 'NOPE1234')).toBeUndefined();
  });
});
