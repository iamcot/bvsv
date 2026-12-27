'use client';

import { SitePicker } from '../../components/site-picker';
import { AlertTriangle, MapPin, MoreHorizontal, Plus } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { useAuth } from '../../components/auth-provider';
import { Avatar } from '../../components/field/avatar';
import { FaceScan } from '../../components/field/face-scan';
import { GeoPermission, useGeoGranted } from '../../components/field/geo-permission';
import { MyAttendance, type SelfHandle, type SelfInfo } from '../../components/field/my-attendance';
import { ScanChooser } from '../../components/field/scan-chooser';
import { PersonSheet } from '../../components/field/person-sheet';
import { StaffRequestSheet } from '../../components/field/staff-request-sheet';
import { StateNote } from '../../components/ui';
import {
  checkGeo,
  hm,
  STATUS_LABEL,
  statusOf,
  type Board,
  type BoardPerson,
  type BoardShift,
} from '../../lib/field-board';
import { getPosition, newKey, submitPunch, type Geo } from '../../lib/punch';
import { link } from '../../lib/return-to';
import { useApi } from '../../lib/use-api';

type Site = { id: string; name: string; code: string; isSingleGuard?: boolean };
const SITE_KEY = 'bvsv.field.site';

/** Radar định vị: vòng đồng tâm, tia quét xoay và chấm giữa (màu theo trạng thái qua currentColor). */
function RadarSweep() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden className="fx-radar">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.6" opacity="0.55" />
      <circle cx="12" cy="12" r="5.5" stroke="currentColor" strokeWidth="1.4" opacity="0.55" />
      <g className="fx-sweep">
        <path d="M12 12 L12 2 A10 10 0 0 1 20.7 7 Z" fill="currentColor" opacity="0.35" />
        <line x1="12" y1="12" x2="12" y2="2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </g>
      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
    </svg>
  );
}

/**
 * Trang trực ca của cán bộ (thiết kế B): số người đã vào, thanh tiến độ từng người, lưới nhân viên chia theo vị trí gác.
 * Chạm ô người chưa vào = chấm vào ngay (thủ công); chạm người đã vào = mở popup để hoàn tác chấm nhầm (hoặc chấm ra khi tới giờ).
 * Nút ⋯ ở góc ô và các cách chấm khác nằm trong popup. Nút giữa thanh tab: chấm cho mình hoặc nhận diện khuôn mặt chấm hộ (QR tạm tắt).
 */
export default function FieldHome() {
  const { can } = useAuth();
  const others = can('attendance.write');
  const selfRef = useRef<SelfHandle>(null);
  const boardRef = useRef<BoardHandle>(null);
  const [self, setSelf] = useState<SelfInfo | null>(null);
  const [hasShift, setHasShift] = useState<boolean | null>(null);
  const [wanted, setWanted] = useState(false);
  const [choose, setChoose] = useState(false);

  // Nút tròn giữa thanh tab (từ trang khác chuyển về bằng /?scan=1).
  useEffect(() => {
    const open = () => setWanted(true);
    window.addEventListener('bvsv-scan', open);
    if (new URLSearchParams(window.location.search).has('scan')) {
      window.history.replaceState(null, '', '/');
      open();
    }
    return () => window.removeEventListener('bvsv-scan', open);
  }, []);

  // Chỉ một việc làm được thì mở luôn; cả hai (hoặc chấm bằng nút, dễ bấm nhầm) thì hỏi.
  useEffect(() => {
    if (!wanted || !self || (others && hasShift === null)) return;
    setWanted(false);
    const forOthers = others && Boolean(hasShift);
    if (self.linked && self.method === 'face' && !forOthers) selfRef.current?.start();
    else if (!self.linked && others) boardRef.current?.scan();
    else setChoose(true);
  }, [wanted, self, others, hasShift]);

  return (
    <div className="space-y-4">
      <MyAttendance others={others} handle={selfRef} onInfo={setSelf} />
      {others ? <SiteBoard handle={boardRef} onShift={setHasShift} /> : null}
      {choose && self ? (
        <ScanChooser
          self={self}
          others={others && Boolean(hasShift)}
          onSelf={() => selfRef.current?.start()}
          onOthers={() => boardRef.current?.scan()}
          onClose={() => setChoose(false)}
        />
      ) : null}
    </div>
  );
}

type BoardHandle = { scan: () => void };

/** Phần chấm hộ của người quản lý mục tiêu. */
function SiteBoard({
  handle,
  onShift,
}: {
  handle: Ref<BoardHandle>;
  /** `null` khi còn đang tải, chưa biết có ca trong khung chấm hay không. */
  onShift: (has: boolean | null) => void;
}) {
  const { can } = useAuth();
  const sites = useApi<{ items: Site[]; total: number }>('/api/sites?pageSize=2&isActive=true');
  const [siteId, setSiteId] = useState('');
  // Ngày giờ lấy theo hiện tại (máy chủ chỉ trả các ca đang trong khung chấm); ca tự chọn theo khung giờ, cán bộ vẫn đổi được.
  const [shiftPick, setShiftPick] = useState<string | null>(null);
  const board = useApi<Board>(siteId ? `/api/attendance/sites/${siteId}/board` : null);
  const [geo, setGeo] = useState<Geo | null>(null);
  const [geoTried, setGeoTried] = useState(false);
  const [geoDetail, setGeoDetail] = useState(false);
  const [picked, setPicked] = useState<BoardPerson | null>(null);
  const [scan, setScan] = useState(false);
  const [askStaff, setAskStaff] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const busy = useRef(new Set<string>());

  const list = sites.data?.items ?? [];
  useEffect(() => {
    if (!list.length) return;
    const saved = localStorage.getItem(SITE_KEY);
    setSiteId((cur) => cur || saved || list[0]!.id);
  }, [list]);
  useEffect(() => {
    if (siteId) localStorage.setItem(SITE_KEY, siteId);
    setShiftPick(null);
  }, [siteId]);
  useEffect(() => {
    const t = setInterval(board.reload, 30_000);
    return () => clearInterval(t);
  }, [board.reload]);
  useGeoGranted(setGeo);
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
  useImperativeHandle(handle, () => ({ scan: () => setScan(true) }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const site = board.data?.site.id === siteId ? board.data.site : undefined;
  const shifts = site ? (board.data?.shifts ?? []) : [];
  const shiftKey = (x: BoardShift) => `${x.workDate}-${x.shift.id}`;
  /** Ca của khung giờ hiện tại: ca đang mở chấm vào/ra, rồi tới ca có giờ hiện tại nằm trong ca, còn lại ca đầu. */
  const autoShift = shifts.find((x) => x.canCheckIn || x.canCheckOut) ?? shifts[0];
  const sh: BoardShift | undefined = shifts.find((x) => shiftKey(x) === shiftPick) ?? autoShift;
  // Nút giữa mở thẳng nhận diện tự động; chưa có ca trong khung chấm thì báo thay vì mở camera vô ích.
  useEffect(() => {
    if (scan && site && !board.loading && !sh) {
      setScan(false);
      setToast({ ok: false, text: 'Hiện chưa có ca trong khung chấm công để nhận diện.' });
    }
  }, [scan, site, sh, board.loading]);
  const settled =
    !sites.loading && (Boolean(sites.error) || list.length === 0 || Boolean(board.error) || Boolean(site));
  const hasShift = settled ? Boolean(sh) : null;
  useEffect(() => onShift(hasShift), [hasShift, onShift]);
  const canPunch = can('attendance.write');
  const g = checkGeo(site, geo);
  const postName = (id: string | null) => sh?.posts.find((p) => p.postId === id)?.name ?? null;

  const stats = useMemo(() => {
    const people = sh?.people ?? [];
    const active = people.filter(
      (p) => statusOf(p) !== 'swapped' && statusOf(p) !== 'leave' && statusOf(p) !== 'absent',
    );
    const inn = active.filter((p) => p.state !== 'not_in').length;
    // Mẫu số theo định biên (tổng quân số các vị trí) khi đã có định biên; chưa có thì theo số người xếp ca.
    const req = (sh?.posts ?? []).reduce((n, p) => n + (p.required ?? 0), 0);
    const unassigned = active.filter(
      (p) => !p.postId && (sh?.posts ?? []).some((x) => x.postId !== null),
    ).length;
    return { total: req > 0 ? req : active.length, req, inn, not: active.length - inn, unassigned, people };
  }, [sh]);
  const gapPosts = (sh?.posts ?? []).filter((p) => p.gap);
  const missingTotal = gapPosts.reduce((n, p) => n + (p.gap ?? 0), 0);

  /** Chạm ô người chưa vào: chấm vào ngay (thủ công). Người chưa có vị trí gác thì mở popup để chọn vị trí. */
  const quickPunch = useCallback(
    async (p: BoardPerson) => {
      if (!site || !sh || busy.current.has(p.rosterEntryId)) return;
      const needPost = !p.postId && sh.posts.some((x) => x.postId !== null);
      if (needPost) return setPicked(p);
      busy.current.add(p.rosterEntryId);
      const pos = (await getPosition()) ?? geo;
      const body = {
        idempotencyKey: newKey(),
        method: 'manual',
        kind: 'in',
        siteId: site.id,
        employeeId: p.employeeId,
        rosterEntryId: p.rosterEntryId,
        ...(pos ?? {}),
      };
      const r = await submitPunch(body, `Vào · ${p.fullName} · ${site.name}`);
      busy.current.delete(p.rosterEntryId);
      if (r.status === 'ok')
        setToast({ ok: true, text: `${p.fullName} đã vào. Chạm vào ô để hoàn tác nếu chấm nhầm.` });
      else if (r.status === 'queued')
        setToast({
          ok: true,
          text: `Mất mạng: lượt chấm của ${p.fullName} đã lưu trên máy, sẽ tự gửi khi có mạng.`,
        });
      else setToast({ ok: false, text: r.message });
      board.reload();
    },
    [site, sh, geo, board],
  );

  const tile = (p: BoardPerson) => {
    const st = statusOf(p);
    const inWin = p.canCheckIn ?? sh?.canCheckIn ?? false;
    const quick = canPunch && st === 'not_in' && inWin && !sh?.locked;
    const cls = st === 'in' ? 'in' : st === 'out' ? 'out' : st === 'not_in' ? 'not' : 'off';
    return (
      <li key={p.rosterEntryId} className="relative">
        <div
          role="button"
          tabIndex={0}
          aria-label={`${p.fullName}: ${STATUS_LABEL[st]}`}
          className={`fx-tile ${cls}`}
          onClick={() => canPunch && (quick ? void quickPunch(p) : setPicked(p))}
          onKeyDown={(e) =>
            (e.key === 'Enter' || e.key === ' ') && canPunch && (quick ? void quickPunch(p) : setPicked(p))
          }
        >
          <span className="fx-ring">
            <Avatar
              siteId={site!.id}
              employeeId={p.employeeId}
              name={p.fullName}
              hasPhoto={p.hasPhoto}
              size={56}
            />
          </span>
          {p.outOfRangeM !== null ? (
            <span
              className="absolute top-2 left-2 rounded-full bg-amber-100 p-0.5 text-amber-700"
              title={`Chấm ngoài bán kính, cách mục tiêu ${p.outOfRangeM} m`}
            >
              <AlertTriangle size={16} aria-label="Chấm ngoài bán kính" />
            </span>
          ) : null}
          <b className="fx-name">{p.fullName}</b>
          <span className="fx-st">
            {st === 'not_in'
              ? quick
                ? 'Chấm vào'
                : 'Chưa vào'
              : st === 'in'
                ? `Vào ${hm(p.inAt)}`
                : st === 'out'
                  ? `Ra ${hm(p.outAt)}`
                  : STATUS_LABEL[st]}
          </span>
          {p.source === 'swap' ? (
            <span className="text-[11px] font-semibold text-violet-700">Trực thay</span>
          ) : p.source === 'dispatch' ? (
            <span className="text-[11px] font-semibold text-[color:var(--fx-gold)]">
              Điều động tới · chấm công tự động đúng giờ
            </span>
          ) : null}
        </div>
        {canPunch ? (
          <button
            className="fx-more"
            aria-label={`Thêm thao tác cho ${p.fullName}`}
            onClick={() => setPicked(p)}
          >
            <MoreHorizontal size={20} />
          </button>
        ) : null}
      </li>
    );
  };

  const order = { not_in: 0, in: 1, out: 1, leave: 2, absent: 2, swapped: 3 } as const;
  const zones = (sh?.posts ?? []).map((z) => {
    const people = stats.people
      .filter((p) => p.postId === z.postId || (sh?.posts.length === 1 && p.postId === null))
      .sort((a, b) => order[statusOf(a)] - order[statusOf(b)]);
    return { z, people };
  });

  return (
    <div className="space-y-4">
      {(sites.data?.total ?? list.length) > 1 ? (
        <SitePicker className="w-full" value={siteId} onChange={(id) => id && setSiteId(id)} />
      ) : list.length === 1 ? (
        <h1 className="text-[20px] font-extrabold">{list[0]!.name}</h1>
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
        <div>
          <button
            type="button"
            className={`fx-geo ${g.kind === 'ok' ? 'ok' : g.kind === 'unknown' && !geoTried ? 'seek' : g.kind === 'no_site_geo' ? 'idle' : 'warn'}`}
            onClick={() => setGeoDetail((v) => !v)}
            aria-expanded={geoDetail}
          >
            {g.kind === 'no_site_geo' ? <MapPin size={18} /> : <RadarSweep />}
            {g.kind === 'ok'
              ? 'Đang trong phạm vi'
              : g.kind === 'far'
                ? 'Đang ở ngoài phạm vi'
                : g.kind === 'no_site_geo'
                  ? 'Mục tiêu chưa có tọa độ'
                  : geoTried
                    ? 'Chưa định vị được, hãy bật GPS'
                    : 'Đang định vị…'}
          </button>
          {geo ? null : (
            <div className="mt-2">
              <GeoPermission tried={geoTried} />
            </div>
          )}
          {geoDetail && (g.kind === 'ok' || g.kind === 'far') ? (
            <p className="mt-1 px-1 text-[12px] text-muted">
              Cách mục tiêu {g.distance} m (cho phép {g.radius} m)
            </p>
          ) : null}
        </div>
      ) : null}

      {shifts.length > 0 && site ? (
        <div className="fx-seg" role="tablist" aria-label="Ca">
          {shifts.map((x) => {
            const on = shiftKey(x) === (sh ? shiftKey(sh) : '');
            return (
              <button
                key={shiftKey(x)}
                role="tab"
                aria-selected={on}
                className={on ? 'on' : ''}
                onClick={() => setShiftPick(shiftKey(x))}
              >
                <span className="block">{x.shift.name}</span>
                <span className="block text-[11px] font-semibold opacity-80">
                  {x.shift.startTime}–{x.shift.endTime}
                  {' · '}
                  {x.locked
                    ? 'Đã khóa'
                    : x.canCheckIn
                      ? 'Đang chấm vào'
                      : x.canCheckOut
                        ? 'Đang chấm ra'
                        : 'Ngoài khung chấm'}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {site && !board.loading && !sh ? (
        <p className="text-[13px] text-muted">Hiện chưa có ca trong khung chấm công.</p>
      ) : null}

      {sh && site ? (
        <>
          <section aria-label="Tình hình ca">
            <div className="flex items-end justify-between">
              <div className="fx-big">
                {stats.inn}
                <i>/{stats.total}</i>
              </div>
              <div className="pb-1 text-right text-[13px] leading-6 text-[color:var(--fx-mut)]">
                <b className="text-[color:var(--fx-ink)]">{stats.not}</b> chưa vào
                {stats.unassigned ? (
                  <>
                    <br />
                    {stats.unassigned} người chưa gán vị trí
                  </>
                ) : null}
                {missingTotal ? (
                  <>
                    <br />
                    <b className="text-[color:var(--fx-bad)]">Thiếu {missingTotal}</b> theo định biên
                  </>
                ) : null}
              </div>
            </div>
            <div className="fx-prog mt-3" aria-hidden>
              {[...stats.people]
                .filter((p) => !['leave', 'absent', 'swapped'].includes(statusOf(p)))
                .sort((a, b) => order[statusOf(a)] - order[statusOf(b)])
                .reverse()
                .map((p) => (
                  <i key={p.rosterEntryId} className={p.state === 'not_in' ? 'n' : 'f'} />
                ))}
            </div>
          </section>

          {gapPosts.length ? (
            <div className="fx-alert" role="alert">
              <div className="flex-1 text-[13px] leading-snug">
                <b>Thiếu người ở {gapPosts.length} vị trí</b>
                {gapPosts.map((p) => `${p.name} −${p.gap}`).join(' · ')}
              </div>
              {can('dispatch.write') ? (
                <Link
                  className="fx-gold-btn flex items-center"
                  href={link('/thao-tac', {
                    tab: 'dieu-dong',
                    new: '1',
                    site: site.id,
                    date: sh.workDate,
                    shift: sh.shift.id,
                    reason: 'Bù thiếu người',
                    from: '/',
                    fromLabel: 'Trực ca',
                  })}
                >
                  Điều động
                </Link>
              ) : canPunch &&
                !sh.locked &&
                !sh.staffRequest?.status.match(/^(open|acknowledged|resolved)$/) ? (
                <button className="fx-gold-btn" onClick={() => setAskStaff(true)}>
                  Xin bù
                </button>
              ) : null}
            </div>
          ) : null}

          {sh.staffRequest &&
          (sh.staffRequest.status === 'open' || sh.staffRequest.status === 'acknowledged') ? (
            <p className="note-warn px-3 py-2 text-[13px]">
              Đã xin {sh.staffRequest.expected ?? 'thêm'} người ·{' '}
              {sh.staffRequest.status === 'open'
                ? 'chờ cán bộ nhận xử lý'
                : `đang xử lý, đã điều ${sh.staffRequest.assigned}${sh.staffRequest.expected ? `/${sh.staffRequest.expected}` : ''}`}
            </p>
          ) : sh.staffRequest?.status === 'resolved' ? (
            <p className="note-ok px-3 py-2 text-[13px]">
              Yêu cầu bù người đã được điều đủ. Người tới sẽ hiện trong lưới để chấm vào.
            </p>
          ) : null}
          {!can('dispatch.write') &&
          canPunch &&
          !sh.locked &&
          !sh.staffRequest?.status.match(/^(open|acknowledged|resolved)$/) &&
          gapPosts.length === 0 &&
          sh.posts.length === 0 ? (
            <button className="fx-gold-btn w-full" onClick={() => setAskStaff(true)}>
              Xin người bù cho ca này
            </button>
          ) : null}

          {zones.map(({ z, people }) => {
            const free = Math.max(0, (z.required ?? 0) - z.rostered);
            if (!people.length && !free) return null;
            return (
              <section key={z.postId ?? 'none'} aria-label={z.postId === null ? 'Chưa gán vị trí' : z.name}>
                <div className="mb-2 flex items-center gap-2">
                  <h2 className="text-[15px] font-extrabold">
                    {z.postId === null ? 'Chưa gán vị trí' : z.name}
                  </h2>
                  {z.postId !== null ? (
                    <span className={`fx-zone-count ${z.gap ? 'gap' : ''}`}>
                      {z.required === null
                        ? `${z.checkedIn} người · chưa có định biên`
                        : `${z.checkedIn}/${z.required}`}
                    </span>
                  ) : null}
                </div>
                <ul className="fx-tiles">
                  {people.map(tile)}
                  {Array.from({ length: free }, (_, k) => (
                    <li key={`free${k}`} className="fx-empty">
                      <Plus size={22} />
                      Trống · cần người
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {sh.people.length === 0 ? (
            <p className="text-[13px] text-muted">
              Ca này chưa xếp người. Danh sách nhân viên của mục tiêu ở tab{' '}
              <Link className="underline" href="/nhan-vien">
                Nhân viên
              </Link>
              .
            </p>
          ) : null}
        </>
      ) : null}

      {toast && !picked ? (
        <div className="fx-toast" role="status">
          <span className={toast.ok ? '' : 'text-[color:var(--fx-gold2)]'}>{toast.text}</span>
          <button onClick={() => setToast(null)}>Đóng</button>
        </div>
      ) : null}

      {picked && sh && site ? (
        <PersonSheet
          site={site}
          shift={sh}
          person={picked}
          postName={postName(picked.postId)}
          method="manual"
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
      {scan && sh && site ? (
        <FaceScan site={site} shift={sh} geo={geo} onDone={board.reload} onClose={() => setScan(false)} />
      ) : null}
    </div>
  );
}
