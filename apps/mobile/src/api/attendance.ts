/** Bảng ca và lượt chấm từ API chấm công (docs/ops/cham-cong-api.md). */
import { hhmmToMin } from './mappers';
import type { AttendanceEvent, Guard, Post, RosterEntry, Site } from '../types';

export type ApiBoardPost = {
  postId: string | null;
  name: string;
  required: number | null;
  rostered: number;
  checkedIn: number;
  checkedOut: number;
  gap: number | null;
};
export type ApiBoardPerson = {
  rosterEntryId: string;
  employeeId: string;
  fullName: string;
  postId: string | null;
  source?: string;
  state: 'not_in' | 'in' | 'out';
  inAt: string | null;
  outAt: string | null;
};
export type ApiBoardShift = {
  workDate: string;
  shift: { id: string; code: string; name: string; startTime: string; endTime: string };
  windows: {
    checkinFrom: string;
    checkinTo: string;
    checkoutFrom: string;
    checkoutTo: string;
    lockAt: string;
  };
  canCheckIn: boolean;
  canCheckOut: boolean;
  locked: boolean;
  posts: ApiBoardPost[];
  people: ApiBoardPerson[];
};
export type ApiBoard = { serverNow: string; shifts: ApiBoardShift[] };

export type SiteFlags = {
  shiftId: string | null;
  canCheckIn: boolean;
  canCheckOut: boolean;
  locked: boolean;
  /** Mốc thời gian server lúc lấy bảng, để biết app lệch bao nhiêu. */
  serverNow: number;
  /** Có ca đang trong khung hay không. */
  hasShift: boolean;
};

/** Ca ưu tiên: đang cho chấm vào/ra; nếu không có thì ca đầu tiên (sắp tới). */
export function pickShift(shifts: ApiBoardShift[]): ApiBoardShift | undefined {
  return shifts.find((s) => s.canCheckIn || s.canCheckOut) ?? shifts.find((s) => !s.locked) ?? shifts[0];
}

export function mapBoard(
  board: ApiBoard,
  site: Site,
): { site: Site; roster: RosterEntry[]; people: Guard[]; events: AttendanceEvent[]; flags: SiteFlags } {
  const sh = pickShift(board.shifts);
  const serverNow = Date.parse(board.serverNow);
  if (!sh)
    return {
      site,
      roster: [],
      people: [],
      events: [],
      flags: {
        shiftId: null,
        canCheckIn: false,
        canCheckOut: false,
        locked: false,
        serverNow,
        hasShift: false,
      },
    };

  const posts: Post[] = sh.posts.map((p) => ({
    id: p.postId ?? `${site.id}:none`,
    name: p.name,
    // Chưa cấu hình định biên: lấy số người đã xếp để không báo thiếu sai.
    required: p.required ?? p.rostered,
  }));
  const mapped: Site = {
    ...site,
    shiftStartMin: hhmmToMin(sh.shift.startTime),
    shiftEndMin: hhmmToMin(sh.shift.endTime),
    posts: posts.length ? posts : site.posts,
  };
  const roster: RosterEntry[] = [];
  const people: Guard[] = [];
  const events: AttendanceEvent[] = [];
  for (const p of sh.people) {
    const postId = p.postId ?? `${site.id}:none`;
    roster.push({
      guardId: p.employeeId,
      siteId: site.id,
      postId,
      rosterEntryId: p.rosterEntryId,
      dispatchId: p.source === 'dispatch' ? p.rosterEntryId : undefined,
    });
    people.push({
      id: p.employeeId,
      code: '',
      name: p.fullName,
      phone: '',
      level: 'Bảo vệ',
      region: site.region,
      branch: site.branch,
      homeSiteId: site.id,
      manager: 'me',
    });
    if (p.inAt)
      events.push({
        id: `${p.rosterEntryId}:in`,
        guardId: p.employeeId,
        siteId: site.id,
        postId,
        kind: 'in',
        method: 'unknown',
        at: Date.parse(p.inAt),
      });
    if (p.outAt)
      events.push({
        id: `${p.rosterEntryId}:out`,
        guardId: p.employeeId,
        siteId: site.id,
        postId,
        kind: 'out',
        method: 'unknown',
        at: Date.parse(p.outAt),
      });
  }
  return {
    site: mapped,
    roster,
    people,
    events,
    flags: {
      shiftId: sh.shift.id,
      canCheckIn: sh.canCheckIn,
      canCheckOut: sh.canCheckOut,
      locked: sh.locked,
      serverNow,
      hasShift: true,
    },
  };
}
