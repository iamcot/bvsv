import { ConflictException } from '@nestjs/common';
import { recomputeDay, toTimes, ymd, type Tx } from '@bvsv/core';
import { shiftOccurrence } from '@bvsv/shared';
import { ensureReplacement } from '../replacements/replacement-core.js';

/**
 * Đơn xin nghỉ phép / đổi ca: luật thuần và phần áp vào lịch khi đơn được duyệt bước cuối.
 * Không sửa công trực tiếp: chỉ đổi lịch ca (`roster_entries`) như thao tác báo nghỉ / đổi ca trên trang trực ca,
 * rồi tính lại công ngày. Ca đã khóa hoặc đã có lượt chấm thì bỏ qua (sửa bằng đơn giải trình).
 */

export const LEAVE_MAX_DAYS = 31;

/** Các ngày YYYY-MM-DD từ `from` tới `to` (gồm cả hai đầu). */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86400_000)
    out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** Lỗi khi lập đơn nghỉ: null là hợp lệ. `today` theo giờ VN. */
export function leaveProblem(from: string, to: string, today: string): string | null {
  if (from < today) return 'Không xin nghỉ cho ngày đã qua';
  if (to < from) return 'Ngày cuối phải sau hoặc bằng ngày đầu';
  if (datesBetween(from, to).length > LEAVE_MAX_DAYS)
    return `Mỗi đơn nghỉ tối đa ${LEAVE_MAX_DAYS} ngày, chia thành nhiều đơn`;
  return null;
}

export interface SwapProposed {
  /** Người trực thay ca của nhân viên trong đơn. */
  toEmployeeId: string;
  /** Đổi lại: ca của người trực thay mà nhân viên trong đơn sẽ trực bù (tùy chọn). */
  backRosterEntryId?: string;
}

export interface OutcomeEntry {
  rosterEntryId: string;
  siteId: string;
  siteName: string;
  workDate: string;
  shiftTemplateId: string;
  shiftName: string;
  /** applied = đã cập nhật; locked / has_punches / already = bỏ qua. */
  result: 'applied' | 'locked' | 'has_punches' | 'already';
  /** Yêu cầu bù người đã mở cho ca trống (đơn nghỉ). */
  alertId?: string;
}

export interface Outcome {
  entries: OutcomeEntry[];
  /** Đơn đổi ca: ca mới của người trực thay (và của nhân viên nếu đổi lại). */
  swaps?: { from: string; to: string; toName: string; rosterEntryId: string; newEntryId: string }[];
}

const conflict = (code: string, message: string) => new ConflictException({ code, message });

type EntryRow = Awaited<ReturnType<typeof loadEntry>>;
async function loadEntry(tx: Tx, id: string) {
  return tx.rosterEntry.findUnique({
    where: { id },
    include: {
      shiftTemplate: true,
      site: { select: { name: true } },
      employee: { select: { person: { select: { fullName: true } } } },
    },
  });
}

/** Ca còn sửa được lịch: chưa quá giờ khóa, công ngày chưa khóa, chưa có lượt chấm hiệu lực. */
async function openState(
  tx: Tx,
  e: NonNullable<EntryRow>,
  now: Date,
): Promise<'open' | 'locked' | 'has_punches'> {
  const occ = shiftOccurrence(ymd(e.workDate), toTimes(e.shiftTemplate));
  if (now > occ.lockAt) return 'locked';
  const day = await tx.attendanceDay.findFirst({
    where: { rosterEntryId: e.id },
    select: { lockedAt: true },
  });
  if (day?.lockedAt) return 'locked';
  const events = await tx.attendanceEvent.findMany({
    where: { rosterEntryId: e.id },
    select: { id: true, kind: true, voidsEventId: true },
  });
  const voided = new Set(events.filter((x) => x.voidsEventId).map((x) => x.voidsEventId as string));
  return events.some((x) => x.kind !== 'void' && !voided.has(x.id)) ? 'has_punches' : 'open';
}

const outcomeOf = (e: NonNullable<EntryRow>, result: OutcomeEntry['result']): OutcomeEntry => ({
  rosterEntryId: e.id,
  siteId: e.siteId,
  siteName: e.site.name,
  workDate: ymd(e.workDate),
  shiftTemplateId: e.shiftTemplateId,
  shiftName: e.shiftTemplate.name,
  result,
});

export type LeaveKind = 'paid' | 'sick' | 'unpaid' | 'training';
export const LEAVE_KINDS: readonly LeaveKind[] = ['paid', 'sick', 'unpaid', 'training'];
/** Loại đơn nghỉ → báo nghỉ trên ca (P có phép, O ốm, KL không lương, DT đào tạo). */
export const LEAVE_KIND_ABSENCE = {
  paid: 'leave',
  sick: 'sick',
  unpaid: 'unpaid',
  training: 'training',
} as const;
const LEAVE_KIND_LABEL: Record<LeaveKind, string> = {
  paid: 'Nghỉ phép',
  sick: 'Nghỉ ốm',
  unpaid: 'Nghỉ không lương',
  training: 'Đào tạo',
};
export const leaveKindOf = (proposed: unknown): LeaveKind => {
  const k = (proposed as { leaveKind?: string } | null)?.leaveKind;
  return LEAVE_KINDS.includes(k as LeaveKind) ? (k as LeaveKind) : 'paid';
};

/** Loại báo nghỉ của từng đơn nghỉ (theo mã đơn), để ca xếp sau đó mang đúng loại. */
export async function leaveAbsenceByCode(
  db: Pick<Tx, 'correctionRequest'>,
  codes: string[],
): Promise<Map<string, (typeof LEAVE_KIND_ABSENCE)[LeaveKind]>> {
  const rows = codes.length
    ? await db.correctionRequest.findMany({
        where: { code: { in: codes } },
        select: { code: true, proposed: true },
      })
    : [];
  return new Map(rows.map((x) => [x.code, LEAVE_KIND_ABSENCE[leaveKindOf(x.proposed)]]));
}

/**
 * Duyệt đơn nghỉ: mọi ca `planned` của nhân viên trong khoảng ngày thành nghỉ có phép (P, ca vẫn trong lịch để định
 * biên báo thiếu). Ca chưa kết thúc thì mở yêu cầu bù người (đã nhận xử lý bởi người duyệt, không leo thang) để
 * cán bộ điều động/xếp bù; trùng yêu cầu đang mở của ca đó thì tăng số người cần.
 */
export async function applyLeave(
  tx: Tx,
  r: {
    id: string;
    code: string;
    employeeId: string;
    workDate: Date;
    toDate: Date | null;
    proposed?: unknown;
  },
  approverId: string,
  now: Date,
): Promise<Outcome> {
  const kind = leaveKindOf(r.proposed);
  const absence = LEAVE_KIND_ABSENCE[kind];
  await tx.$queryRaw`SELECT id FROM employees WHERE id = ${r.employeeId} FOR UPDATE`;
  const rows = await tx.rosterEntry.findMany({
    where: {
      employeeId: r.employeeId,
      status: 'planned',
      workDate: { gte: r.workDate, lte: r.toDate ?? r.workDate },
    },
    select: { id: true },
    orderBy: [{ workDate: 'asc' }, { shiftTemplateId: 'asc' }],
  });
  const name =
    (
      await tx.employee.findUnique({
        where: { id: r.employeeId },
        select: { person: { select: { fullName: true } } },
      })
    )?.person.fullName ?? '';
  const entries: OutcomeEntry[] = [];
  for (const { id } of rows) {
    const e = (await loadEntry(tx, id)) as NonNullable<EntryRow>;
    if (e.absence === absence) {
      entries.push(outcomeOf(e, 'already'));
      continue;
    }
    const st = await openState(tx, e, now);
    if (st !== 'open') {
      entries.push(outcomeOf(e, st));
      continue;
    }
    await tx.rosterEntry.update({
      where: { id },
      data: {
        absence,
        absenceNote: `${LEAVE_KIND_LABEL[kind]} theo đơn ${r.code}`,
        absenceBy: approverId,
        absenceAt: now,
      },
    });
    await recomputeDay(tx, id, now);
    const o = outcomeOf(e, 'applied');
    const occ = shiftOccurrence(o.workDate, toTimes(e.shiftTemplate));
    if (now < occ.endAt) {
      o.alertId = await openCover(tx, e, `Nghỉ phép: ${name} (đơn ${r.code})`, approverId, now);
      // D11: mỗi ca trống từ đơn nghỉ phép thành một yêu cầu thay ca để theo dõi tới khi có người chấm vào.
      await ensureReplacement(
        tx,
        e,
        {
          reason: kind === 'sick' ? 'sick' : 'leave',
          source: 'leave_request',
          note: `${LEAVE_KIND_LABEL[kind]} theo đơn ${r.code}`,
          createdBy: approverId,
        },
        now,
      );
    }
    entries.push(o);
  }
  return { entries };
}

/** Mở (hoặc cộng thêm 1 người vào) yêu cầu bù người cho ca trống. */
async function openCover(tx: Tx, e: NonNullable<EntryRow>, note: string, approverId: string, now: Date) {
  const open = await tx.alert.findFirst({
    where: {
      kind: 'staff_request',
      siteId: e.siteId,
      shiftTemplateId: e.shiftTemplateId,
      workDate: e.workDate,
      status: { in: ['open', 'acknowledged'] },
    },
    orderBy: { openedAt: 'desc' },
  });
  if (open) {
    await tx.alert.update({
      where: { id: open.id },
      data: {
        expected: (open.expected ?? 1) + 1,
        note: `${open.note ? `${open.note}; ` : ''}${note}`.slice(0, 500),
      },
    });
    return open.id;
  }
  const row = await tx.alert.create({
    data: {
      kind: 'staff_request',
      siteId: e.siteId,
      postId: null,
      workDate: e.workDate,
      shiftTemplateId: e.shiftTemplateId,
      expected: 1,
      actual: 0,
      level: 1,
      status: 'acknowledged',
      openedAt: now,
      ackBy: approverId,
      ackAt: now,
      note: note.slice(0, 500),
      createdBy: approverId,
    },
  });
  return row.id;
}

/** Chuyển một ca sang người khác (như đổi ca trên trang trực ca). Lỗi thì ném 409, transaction của quyết định hoàn tác. */
async function moveEntry(
  tx: Tx,
  entryId: string,
  toEmployeeId: string,
  code: string,
  approverId: string,
  now: Date,
) {
  const e = await loadEntry(tx, entryId);
  if (!e) throw conflict('roster_missing', 'Ca trong đơn không còn trong lịch');
  const who = e.employee.person.fullName;
  const day = ymd(e.workDate).split('-').reverse().join('/');
  if (e.status !== 'planned' || e.absence === 'swapped')
    throw conflict(
      'not_planned',
      `Ca ${e.shiftTemplate.name} ngày ${day} của ${who} đã hủy hoặc đã đổi người`,
    );
  if (e.absence) throw conflict('on_leave', `${who} đã báo nghỉ ca ${e.shiftTemplate.name} ngày ${day}`);
  const st = await openState(tx, e, now);
  if (st === 'locked') throw conflict('locked', `Ca ${e.shiftTemplate.name} ngày ${day} đã khóa công`);
  if (st === 'has_punches')
    throw conflict('has_punches', `Ca ${e.shiftTemplate.name} ngày ${day} đã có lượt chấm`);
  await tx.$queryRaw`SELECT id FROM employees WHERE id = ${toEmployeeId} FOR UPDATE`;
  const emp = await tx.employee.findUnique({
    where: { id: toEmployeeId },
    select: { id: true, status: true, person: { select: { fullName: true } } },
  });
  if (!emp || emp.status !== 'active')
    throw conflict('employee_inactive', 'Người trực thay không ở trạng thái đang làm việc');
  const key = { employeeId: emp.id, workDate: e.workDate, shiftTemplateId: e.shiftTemplateId };
  const existing = await tx.rosterEntry.findUnique({ where: { employeeId_workDate_shiftTemplateId: key } });
  if (existing?.status === 'planned')
    throw conflict(
      'already_rostered',
      `${emp.person.fullName} đã có lịch ca ${e.shiftTemplate.name} ngày ${day}`,
    );
  const data = {
    siteId: e.siteId,
    postId: e.postId,
    source: 'swap' as const,
    status: 'planned' as const,
    absence: null,
    absenceNote: null,
    absenceBy: null,
    absenceAt: null,
  };
  const repl = existing
    ? await tx.rosterEntry.update({ where: { id: existing.id }, data })
    : await tx.rosterEntry.create({ data: { ...key, ...data } });
  await tx.rosterEntry.update({
    where: { id: e.id },
    data: {
      status: 'cancelled',
      absence: 'swapped',
      absenceNote: `Đổi cho ${emp.person.fullName} (đơn ${code})`.slice(0, 255),
      absenceBy: approverId,
      absenceAt: now,
    },
  });
  return {
    entry: outcomeOf(e, 'applied'),
    swap: {
      from: e.employeeId,
      to: emp.id,
      toName: emp.person.fullName,
      rosterEntryId: e.id,
      newEntryId: repl.id,
    },
  };
}

/** Duyệt đơn đổi ca: người trực thay nhận ca; có "đổi lại" thì nhân viên nhận ca kia của người trực thay. */
export async function applySwap(
  tx: Tx,
  r: { code: string; employeeId: string; rosterEntryId: string | null; proposed: unknown },
  approverId: string,
  now: Date,
): Promise<Outcome> {
  const p = r.proposed as SwapProposed;
  if (!r.rosterEntryId) throw conflict('roster_missing', 'Đơn không có ca cần đổi');
  await tx.$queryRaw`SELECT id FROM employees WHERE id = ${r.employeeId} FOR UPDATE`;
  const a = await moveEntry(tx, r.rosterEntryId, p.toEmployeeId, r.code, approverId, now);
  const out: Outcome = { entries: [a.entry], swaps: [a.swap] };
  if (p.backRosterEntryId) {
    const b = await moveEntry(tx, p.backRosterEntryId, r.employeeId, r.code, approverId, now);
    out.entries.push(b.entry);
    out.swaps?.push(b.swap);
  }
  return out;
}

/** Ngày nghỉ phép đã duyệt theo nhân viên trong khoảng (để xếp ca / tự xếp ca không xếp vào ngày nghỉ). */
export async function approvedLeaveDays(
  db: Pick<Tx, 'correctionRequest'>,
  employeeIds: string[],
  from: Date,
  to: Date,
): Promise<Map<string, Map<string, string>>> {
  const out = new Map<string, Map<string, string>>();
  if (!employeeIds.length) return out;
  const rows = await db.correctionRequest.findMany({
    where: {
      type: 'leave',
      status: 'approved',
      employeeId: { in: employeeIds },
      workDate: { lte: to },
      toDate: { gte: from },
    },
    select: { employeeId: true, workDate: true, toDate: true, code: true },
  });
  for (const r of rows) {
    const m = out.get(r.employeeId) ?? new Map<string, string>();
    for (const d of datesBetween(ymd(r.workDate), ymd(r.toDate ?? r.workDate))) m.set(d, r.code);
    out.set(r.employeeId, m);
  }
  return out;
}
