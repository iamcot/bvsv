import type { AttendanceEvent, Guard, RosterEntry, Site } from '../types';
import { minuteOfDay } from './time';

export const LATE_GRACE_MIN = 10;

export type GuardState = 'in' | 'late' | 'out' | 'waiting' | 'absent';

/** Mốc bắt đầu ca hôm nay (ms), dựa trên `now` và giờ ca của mục tiêu. */
export function shiftStartMs(site: Site, now: number): number {
  const mod = minuteOfDay(now);
  const night = site.shiftEndMin < site.shiftStartMin;
  // Ca qua đêm đang chạy sau nửa đêm thì ca bắt đầu từ hôm qua.
  const dayShift = night && mod < site.shiftEndMin ? -1440 : 0;
  return now - (mod - (site.shiftStartMin + dayShift)) * 60000;
}

export function shiftEndMs(site: Site, now: number): number {
  const start = shiftStartMs(site, now);
  const len = ((site.shiftEndMin - site.shiftStartMin + 1440) % 1440 || 1440) * 60000;
  return start + len;
}

export type ShiftPhase = 'before' | 'running' | 'after';

export function shiftPhase(site: Site, now: number): ShiftPhase {
  const start = shiftStartMs(site, now);
  const end = shiftEndMs(site, now);
  // Ca qua đêm của hôm nay chưa bắt đầu: start nằm sau now khi tính theo "hôm nay"
  if (now < start) return 'before';
  if (now >= end) return 'after';
  return 'running';
}

export function eventsFor(events: AttendanceEvent[], guardId: string, siteId: string, since: number) {
  return events.filter((e) => e.guardId === guardId && e.siteId === siteId && e.at >= since);
}

export function guardState(
  site: Site,
  guardId: string,
  events: AttendanceEvent[],
  now: number,
): {
  state: GuardState;
  inAt?: number;
  outAt?: number;
  lateMin?: number;
  event?: AttendanceEvent;
} {
  const start = shiftStartMs(site, now);
  // Cho phép chấm sớm tối đa 60 phút trước ca.
  const mine = eventsFor(events, guardId, site.id, start - 60 * 60000).sort((a, b) => a.at - b.at);
  const inEv = mine.find((e) => e.kind === 'in');
  const outEv = [...mine].reverse().find((e) => e.kind === 'out');
  if (inEv && outEv && outEv.at > inEv.at)
    return { state: 'out', inAt: inEv.at, outAt: outEv.at, event: outEv };
  if (inEv) {
    const lateMin = Math.round((inEv.at - start) / 60000);
    return {
      state: lateMin > LATE_GRACE_MIN ? 'late' : 'in',
      inAt: inEv.at,
      lateMin: Math.max(0, lateMin),
      event: inEv,
    };
  }
  return { state: now < start ? 'waiting' : 'absent' };
}

export type SiteSummary = {
  required: number;
  scheduled: number;
  present: number;
  missing: number;
  pending: number;
};

export function siteSummary(
  site: Site,
  roster: RosterEntry[],
  events: AttendanceEvent[],
  now: number,
): SiteSummary {
  const required = site.posts.reduce((n, p) => n + p.required, 0);
  const entries = roster.filter((r) => r.siteId === site.id);
  let present = 0;
  for (const r of entries) {
    const st = guardState(site, r.guardId, events, now).state;
    if (st === 'in' || st === 'late') present++;
  }
  const pending = events.filter((e) => e.siteId === site.id && e.pending).length;
  const phase = shiftPhase(site, now);
  const missing = phase === 'before' ? 0 : Math.max(0, required - present);
  return { required, scheduled: entries.length, present, missing, pending };
}

export type PostGroup = { postId: string; name: string; required: number; entries: RosterEntry[] };

export function groupByPost(site: Site, roster: RosterEntry[]): PostGroup[] {
  return site.posts.map((p) => ({
    postId: p.id,
    name: p.name,
    required: p.required,
    entries: roster.filter((r) => r.siteId === site.id && r.postId === p.id),
  }));
}

export function guardById(guards: Guard[], id: string): Guard | undefined {
  return guards.find((g) => g.id === id);
}
