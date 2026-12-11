'use client';

import { AlertTriangle, CalendarX, CheckCircle2, Clock, LogOut, MapPin, Repeat } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../components/auth-provider';
import { Avatar } from '../../components/field/avatar';
import { PersonSheet } from '../../components/field/person-sheet';
import { PunchSheet } from '../../components/field/punch-sheet';
import { StaffRequestSheet } from '../../components/field/staff-request-sheet';
import { Pill, StateNote } from '../../components/ui';
import {
  checkGeo,
  hm,
  loadMethod,
  METHOD_LABEL,
  saveMethod,
  STATUS_LABEL,
  statusOf,
  type Board,
  type BoardPerson,
  type PunchMethod,
  type Status,
} from '../../lib/field-board';
import { getPosition, type Geo } from '../../lib/punch';
import { sendJson, useApi } from '../../lib/use-api';
import { link } from '../../lib/return-to';

type Site = { id: string; name: string; code: string; isSingleGuard?: boolean };
const SITE_KEY = 'bvsv.field.site';

const STATUS_ICON: Record<Status, { icon: typeof Clock; cls: string }> = {
  not_in: { icon: Clock, cls: 'text-muted' },
  in: { icon: CheckCircle2, cls: 'text-green-700' },
  out: { icon: LogOut, cls: 'text-sky-700' },
  leave: { icon: CalendarX, cls: 'text-amber-700' },
  absent: { icon: CalendarX, cls: 'text-red-700' },
  swapped: { icon: Repeat, cls: 'text-violet-700' },
};

/** Trang trực ca của cán bộ: lưới nhân viên theo lịch ca, bấm vào để chấm công / báo nghỉ / đổi ca. */
export default function FieldHome() {
  const { can } = useAuth();
  const sites = useApi<{ items: Site[] }>('/api/sites?pageSize=200&isActive=true');
  const [siteId, setSiteId] = useState('');
  const [shiftIdx, setShiftIdx] = useState(0);
  const board = useApi<Board>(siteId ? `/api/attendance/sites/${siteId}/board` : null);
  const [method, setMethod] = useState<PunchMethod>('manual');
  const [geo, setGeo] = useState<Geo | null>(null);
  const [geoTried, setGeoTried] = useState(false);
  const [picked, setPicked] = useState<BoardPerson | null>(null);
  const [scan, setScan] = useState(false);
  const [askStaff, setAskStaff] = useState(false);

  const list = sites.data?.items ?? [];
  useEffect(() => setMethod(loadMethod()), []);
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
  // Vị trí điện thoại: lấy khi mở trang và mỗi phút để cảnh báo sớm khi ở xa mục tiêu.
  useEffect(() => {
    const run = () =>
      void getPosition().then((p) => {
        if (p) setGeo(p);
        setGeoTried(true);
      });
    run();
    const t = setInterval(run, 60_000);
    return () => clearInterval(t);
  }, []);

  const site = board.data?.site;
  const shifts = board.data?.shifts ?? [];
  const sh = shifts[Math.min(shiftIdx, Math.max(0, shifts.length - 1))];
  const canPunch = can('attendance.write');
  const methods: PunchMethod[] = [
    'manual',
    'face',
    'qr',
    ...(site?.isSingleGuard && can('attendance.remote') ? (['remote'] as const) : []),
  ];
  const activeMethod = methods.includes(method) ? method : 'manual';
  const g = checkGeo(site, geo);
  const postName = (id: string | null) => sh?.posts.find((p) => p.postId === id)?.name ?? null;
  const pick = (m: PunchMethod) => {
    setMethod(m);
    saveMethod(m);
  };
  const [adding, setAdding] = useState<string | null>(null);
  const [addErr, setAddErr] = useState('');
  async function addToShift(employeeId: string, postId: string | null) {
    if (!sh || !site) return;
    setAdding(employeeId);
    setAddErr('');
    const err = await sendJson('POST', '/api/roster', {
      entries: [
        {
          workDate: sh.workDate,
          siteId: site.id,
          shiftTemplateId: sh.shift.id,
          employeeId,
          ...(postId ? { postId } : {}),
        },
      ],
    });
    setAdding(null);
    if (err) setAddErr(err);
    else board.reload();
  }

  return (
    <div className="space-y-3">
      {list.length > 1 ? (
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
      ) : list.length === 1 ? (
        <h1 className="text-[17px] font-extrabold">{list[0]!.name}</h1>
      ) : null}
      <StateNote
        loading={(sites.loading || board.loading) && !board.data}
        error={sites.error || board.error}
      />
      {!sites.loading && list.length === 0 && !sites.error ? (
        <p className="text-[13px] text-muted">
          Bạn chưa được giao mục tiêu nào. Liên hệ quản lý để được giao.
        </p>
      ) : null}

      {site ? (
        <div
          className={`flex items-start gap-2 rounded-md px-3 py-2 text-[12.5px] ${g.kind === 'far' ? 'bg-amber-100 text-amber-900' : 'glass'}`}
        >
          <MapPin size={16} className="mt-0.5 shrink-0" />
          <span>
            {g.kind === 'far'
              ? `Bạn đang cách mục tiêu khoảng ${g.distance} m, vượt bán kính cho phép ${g.radius} m. Lượt chấm vẫn được ghi nhưng sẽ báo cho quản lý.`
              : g.kind === 'ok'
                ? `Trong phạm vi mục tiêu (${g.distance} m / ${g.radius} m, sai số ±${g.accuracy} m).`
                : g.kind === 'no_site_geo'
                  ? 'Mục tiêu chưa cấu hình tọa độ, không kiểm tra được khoảng cách.'
                  : geoTried
                    ? 'Chưa lấy được vị trí. Hãy bật định vị (GPS) cho trình duyệt.'
                    : 'Đang lấy vị trí…'}
          </span>
        </div>
      ) : null}

      {site && canPunch ? (
        <div>
          <div className="hud mb-1">Cách chấm</div>
          <div className="flex gap-1.5" role="radiogroup" aria-label="Cách chấm">
            {methods.map((m) => (
              <button
                key={m}
                role="radio"
                aria-checked={activeMethod === m}
                onClick={() => pick(m)}
                className={`flex-1 rounded-md border py-2 text-[13px] ${activeMethod === m ? 'border-ink bg-ink font-semibold text-brand-500' : 'border-[var(--c-line)]'}`}
              >
                {METHOD_LABEL[m]}
              </button>
            ))}
          </div>
          {activeMethod === 'qr' ? (
            <button className="btn mt-2 w-full" onClick={() => setScan(true)}>
              Quét thẻ bất kỳ (không cần chọn người)
            </button>
          ) : null}
        </div>
      ) : null}

      {shifts.length > 1 ? (
        <div className="flex gap-1.5 overflow-x-auto">
          {shifts.map((s, i) => (
            <button
              key={`${s.workDate}-${s.shift.id}`}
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

      {sh && site ? (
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
            {sh.posts.length ? (
              <div className="flex w-full flex-wrap gap-1.5" aria-label="Trạng thái vị trí gác">
                {sh.posts.map((p) => (
                  <span
                    key={p.postId ?? 'none'}
                    className={`rounded-md border px-2 py-0.5 text-[12px] ${
                      p.postId === null
                        ? 'border-[var(--c-line)] text-muted'
                        : p.gap
                          ? 'border-red-300 bg-red-50 text-red-800'
                          : 'border-green-300 bg-green-50 text-green-800'
                    }`}
                  >
                    {p.postId === null ? 'Chưa gán vị trí' : p.name}{' '}
                    <b>
                      {p.checkedIn}/{p.required ?? '–'}
                    </b>
                    {p.gap ? ` · thiếu ${p.gap}` : p.postId !== null && p.required !== null ? ' · đủ' : ''}
                  </span>
                ))}
              </div>
            ) : null}
            {sh.posts.some((p) => p.gap) && can('dispatch.write') ? (
              <a
                className="w-full text-xs font-semibold text-red-700 underline"
                href={link('/dieu-dong', {
                  new: '1',
                  site: site.id,
                  date: sh.workDate,
                  shift: sh.shift.id,
                  reason: 'Bù thiếu người',
                  from: '/',
                  fromLabel: 'Trực ca',
                })}
              >
                Thiếu người · Điều động người bù
              </a>
            ) : null}
            {sh.staffRequest &&
            (sh.staffRequest.status === 'open' || sh.staffRequest.status === 'acknowledged') ? (
              <div className="w-full rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-[12.5px] text-amber-900">
                Đã xin {sh.staffRequest.expected} người ·{' '}
                {sh.staffRequest.status === 'open'
                  ? 'chờ cán bộ nhận xử lý'
                  : `đang xử lý, đã điều ${sh.staffRequest.assigned}/${sh.staffRequest.expected}`}
              </div>
            ) : sh.staffRequest?.status === 'resolved' ? (
              <div className="w-full rounded-md border border-green-300 bg-green-50 px-3 py-1.5 text-[12.5px] text-green-900">
                Yêu cầu bù {sh.staffRequest.expected} người đã được điều đủ. Người tới sẽ hiện trong lưới để
                chấm vào.
              </div>
            ) : null}
            {!can('dispatch.write') &&
            canPunch &&
            !sh.locked &&
            !(
              sh.staffRequest &&
              (sh.staffRequest.status === 'open' || sh.staffRequest.status === 'acknowledged')
            ) ? (
              <button
                className={`w-full rounded-md border px-3 py-1.5 text-[12.5px] font-semibold ${sh.posts.some((p) => p.gap) ? 'border-red-300 bg-red-50 text-red-800' : 'border-[var(--c-line)]'}`}
                onClick={() => setAskStaff(true)}
              >
                {sh.posts.some((p) => p.gap) ? 'Thiếu người · Xin người bù' : 'Xin người bù cho ca này'}
              </button>
            ) : null}
          </div>

          <ul className="grid auto-rows-fr grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
            {sh.people.map((p) => {
              const st = statusOf(p);
              const I = STATUS_ICON[st];
              return (
                <li key={p.rosterEntryId} className="h-full">
                  <button
                    className={`glass relative flex h-full w-full flex-col items-center justify-start gap-1.5 p-2.5 text-center ${st === 'swapped' ? 'opacity-55' : ''}`}
                    onClick={() => setPicked(p)}
                    disabled={!canPunch}
                  >
                    <Avatar
                      siteId={site.id}
                      employeeId={p.employeeId}
                      name={p.fullName}
                      hasPhoto={p.hasPhoto}
                    />
                    {p.outOfRangeM !== null ? (
                      <span
                        className="absolute top-2 left-2 rounded-full bg-amber-100 p-0.5 text-amber-700"
                        title={`Chấm ngoài bán kính, cách mục tiêu ${p.outOfRangeM} m`}
                      >
                        <AlertTriangle size={16} aria-label="Chấm ngoài bán kính" />
                      </span>
                    ) : null}
                    <span className={`absolute top-2 right-2 rounded-full bg-surface p-0.5 ${I.cls}`}>
                      <I.icon size={18} aria-label={STATUS_LABEL[st]} />
                    </span>
                    <b className="line-clamp-2 min-h-[2.5em] text-[12.5px] leading-tight">{p.fullName}</b>
                    <span className={`text-[11px] ${I.cls}`}>
                      {st === 'in'
                        ? `Vào ${hm(p.inAt)}`
                        : st === 'out'
                          ? `Ra ${hm(p.outAt)}`
                          : STATUS_LABEL[st]}
                    </span>
                    {p.source === 'swap' ? (
                      <span className="text-[10.5px] text-violet-700">Trực thay</span>
                    ) : p.source === 'dispatch' ? (
                      <span className="w-full min-w-0 text-[10.5px] leading-tight">
                        <span className="block font-semibold text-sky-700">Điều động tới</span>
                        <span className="block truncate text-muted">
                          {postName(p.postId) ?? 'Chưa gán vị trí'}
                        </span>
                      </span>
                    ) : postName(p.postId) ? (
                      <span className="block w-full truncate text-[10.5px] text-muted">
                        {postName(p.postId)}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
            {sh.people.length === 0 ? (
              <li className="col-span-full text-[13px] text-muted">
                Ca này chưa xếp người.
                {sh.unrostered?.length ? ' Biên chế của mục tiêu ở bên dưới, xếp vào ca để chấm công.' : ''}
              </li>
            ) : null}
          </ul>
          {sh.unrostered?.length && !sh.locked ? (
            <div className="glass space-y-2 p-3">
              <h2 className="text-[13px] font-bold">
                Biên chế mục tiêu chưa có lịch ca này ({sh.unrostered.length})
              </h2>
              {!can('roster.write') ? (
                <p className="text-xs text-muted">
                  Bạn chưa có quyền xếp ca. Nhờ hành chính xếp ở trang Phân ca, hoặc gửi Xin người bù.
                </p>
              ) : null}
              <ul className="divide-y divide-[var(--c-line)] text-[13px]">
                {sh.unrostered.map((u) => (
                  <li key={u.employeeId} className="flex items-center gap-2 py-1.5">
                    <Avatar
                      siteId={site.id}
                      employeeId={u.employeeId}
                      name={u.fullName}
                      hasPhoto={u.hasPhoto}
                      size={32}
                    />
                    <span className="min-w-0 flex-1 truncate">{u.fullName}</span>
                    {can('roster.write') ? (
                      <button
                        className="btn shrink-0 !px-2.5 !py-1 text-xs"
                        disabled={adding === u.employeeId}
                        onClick={() => void addToShift(u.employeeId, u.postId)}
                      >
                        {adding === u.employeeId ? 'Đang xếp…' : 'Xếp vào ca'}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {addErr ? <p className="text-xs text-red-700">{addErr}</p> : null}
            </div>
          ) : null}
        </>
      ) : null}

      {picked && sh && site ? (
        <PersonSheet
          site={site}
          shift={sh}
          person={picked}
          postName={postName(picked.postId)}
          method={activeMethod}
          geo={geo}
          onClose={() => setPicked(null)}
          onDone={board.reload}
        />
      ) : null}
      {askStaff && sh && site ? (
        <StaffRequestSheet
          siteId={site.id}
          siteName={site.name}
          shift={sh}
          onClose={() => {
            setAskStaff(false);
            board.reload();
          }}
        />
      ) : null}
      {scan && site ? (
        <PunchSheet
          site={site}
          person={null}
          kind="in"
          canRemote={false}
          onClose={() => setScan(false)}
          onDone={board.reload}
        />
      ) : null}
    </div>
  );
}
