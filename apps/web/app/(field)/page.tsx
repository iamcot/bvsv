'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '../../components/auth-provider';
import { PunchSheet, type PunchPerson } from '../../components/field/punch-sheet';
import { Pill, StateNote } from '../../components/ui';
import { useApi } from '../../lib/use-api';

type Site = { id: string; name: string; code: string; isSingleGuard?: boolean };
type Post = {
  postId: string | null;
  name: string;
  required: number | null;
  rostered: number;
  checkedIn: number;
  gap: number | null;
};
type Person = {
  rosterEntryId: string;
  employeeId: string;
  fullName: string;
  postId: string | null;
  state: 'not_in' | 'in' | 'out';
  inAt: string | null;
  outAt: string | null;
};
type Shift = {
  shift: { id: string; name: string; startTime: string; endTime: string };
  canCheckIn: boolean;
  canCheckOut: boolean;
  locked: boolean;
  posts: Post[];
  people: Person[];
};
type Board = { serverNow: string; shifts: Shift[] };

const hm = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Ho_Chi_Minh',
      })
    : '';
const SITE_KEY = 'bvsv.field.site';

/** Trang chủ điểm danh: chọn mục tiêu, xem ca hiện tại và chấm vào/ra. */
export default function FieldHome() {
  const { can } = useAuth();
  const sites = useApi<{ items: Site[] }>('/api/sites?pageSize=200&isActive=true');
  const [siteId, setSiteId] = useState('');
  const [shiftIdx, setShiftIdx] = useState(0);
  const board = useApi<Board>(siteId ? `/api/attendance/sites/${siteId}/board` : null);
  const [sheet, setSheet] = useState<{ person: PunchPerson | null; kind: 'in' | 'out' } | null>(null);

  const list = sites.data?.items ?? [];
  useEffect(() => {
    if (!list.length) return;
    const saved = localStorage.getItem(SITE_KEY);
    setSiteId((cur) => cur || (list.find((s) => s.id === saved) ?? list[0]!).id);
  }, [list]);
  useEffect(() => {
    if (siteId) localStorage.setItem(SITE_KEY, siteId);
    setShiftIdx(0);
  }, [siteId]);
  useEffect(() => {
    const t = setInterval(board.reload, 30_000);
    return () => clearInterval(t);
  }, [board.reload]);

  const site = list.find((s) => s.id === siteId);
  const shifts = board.data?.shifts ?? [];
  const sh = shifts[Math.min(shiftIdx, Math.max(0, shifts.length - 1))];
  const canPunch = can('attendance.write');

  return (
    <div className="space-y-3">
      <label className="block text-[13px]">
        Mục tiêu
        <select className="input mt-1" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
          {list.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <StateNote
        loading={(sites.loading || board.loading) && !board.data}
        error={sites.error || board.error}
      />
      {!sites.loading && list.length === 0 && !sites.error ? (
        <p className="text-[13px] text-muted">
          Bạn chưa được giao mục tiêu nào. Liên hệ quản lý để được giao.
        </p>
      ) : null}

      {site && canPunch ? (
        <button
          className="btn btn-accent w-full !py-3"
          onClick={() => setSheet({ person: null, kind: 'in' })}
        >
          Quét thẻ QR để chấm
        </button>
      ) : null}

      {shifts.length > 1 ? (
        <div className="flex gap-1.5 overflow-x-auto">
          {shifts.map((s, i) => (
            <button
              key={s.shift.id}
              onClick={() => setShiftIdx(i)}
              className={`shrink-0 rounded-md border px-3 py-1.5 text-[12.5px] ${i === shiftIdx ? 'border-ink bg-ink text-brand-500' : 'border-[var(--c-line)]'}`}
            >
              {s.shift.name}
            </button>
          ))}
        </div>
      ) : null}

      {board.data && !sh ? (
        <p className="text-[13px] text-muted">Hiện chưa có ca nào trong khung chấm công tại mục tiêu này.</p>
      ) : null}

      {sh ? (
        <>
          <div className="glass flex flex-wrap items-center gap-2 p-3 text-[13px]">
            <b>{sh.shift.name}</b>
            <span className="text-muted">
              {sh.shift.startTime}–{sh.shift.endTime}
            </span>
            {sh.locked ? <Pill cls="p-idle">Đã khóa</Pill> : null}
            {!sh.locked && sh.canCheckIn ? <Pill cls="p-ok">Đang cho chấm vào</Pill> : null}
            {!sh.locked && sh.canCheckOut ? <Pill cls="p-warn">Đang cho chấm ra</Pill> : null}
            {!sh.locked && !sh.canCheckIn && !sh.canCheckOut ? (
              <Pill cls="p-idle">Ngoài khung chấm</Pill>
            ) : null}
          </div>

          {sh.posts.length ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {sh.posts.map((p) => (
                <div
                  key={p.postId ?? 'none'}
                  className="glass flex items-center justify-between p-2.5 text-[13px]"
                >
                  <span>{p.name}</span>
                  <span className={p.gap ? 'font-bold text-red-700' : 'text-green-800'}>
                    {p.checkedIn}/{p.required ?? p.rostered}
                    {p.gap ? ` · thiếu ${p.gap}` : ''}
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          <ul className="space-y-2">
            {sh.people.map((p) => (
              <li key={p.rosterEntryId} className="glass flex items-center gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <b className="block truncate text-[14px]">{p.fullName}</b>
                  <span className="text-xs text-muted">
                    {p.state === 'not_in'
                      ? 'Chưa vào ca'
                      : p.state === 'in'
                        ? `Vào ${hm(p.inAt)}`
                        : `Vào ${hm(p.inAt)} · Ra ${hm(p.outAt)}`}
                  </span>
                </div>
                {canPunch && p.state === 'not_in' && sh.canCheckIn && !sh.locked ? (
                  <button
                    className="btn btn-accent"
                    onClick={() =>
                      setSheet({
                        person: {
                          employeeId: p.employeeId,
                          name: p.fullName,
                          rosterEntryId: p.rosterEntryId,
                        },
                        kind: 'in',
                      })
                    }
                  >
                    Vào
                  </button>
                ) : null}
                {canPunch && p.state === 'in' && sh.canCheckOut && !sh.locked ? (
                  <button
                    className="btn"
                    onClick={() =>
                      setSheet({
                        person: {
                          employeeId: p.employeeId,
                          name: p.fullName,
                          rosterEntryId: p.rosterEntryId,
                        },
                        kind: 'out',
                      })
                    }
                  >
                    Ra
                  </button>
                ) : null}
              </li>
            ))}
            {sh.people.length === 0 ? (
              <li className="text-[13px] text-muted">Ca này chưa xếp người.</li>
            ) : null}
          </ul>
        </>
      ) : null}

      {sheet && site ? (
        <PunchSheet
          site={site}
          person={sheet.person}
          kind={sheet.kind}
          canRemote={can('attendance.remote')}
          onClose={() => setSheet(null)}
          onDone={board.reload}
        />
      ) : null}
    </div>
  );
}
