'use client';

import { CheckCircle2, ListChecks, SwitchCamera, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/auth';
import { hm, type BoardPerson, type BoardShift, type BoardSite } from '../../lib/field-board';
import { beep, primeBeep } from '../../lib/beep';
import { getPosition, newKey, submitPunch, voidPunch, type Geo } from '../../lib/punch';
import { readError } from '../../lib/use-api';
import { Avatar } from './avatar';

type Top = { employeeId: string; fullName: string; score: number; verdict: 'match' | 'gray' | 'mismatch' };
type Face = { top: Top[]; result: 'match' | 'gray' | 'none'; auto: boolean };
type MatchRes = { faces: Face[]; thresholds: { accept: number; gray: number }; autoScore: number };
type Card = { employeeId: string; top: Top[]; seen: number; blob: Blob; result: 'match' | 'gray' };

const EVERY_MS = 1200;
const KEEP_MS = 5000;

/**
 * Quét khuôn mặt liên tục: camera mở sẵn, mỗi ~1 giây gửi một khung nhỏ lên máy chủ để so khớp 1:N với nhân viên
 * của mục tiêu. Điểm cao (>= `autoScore` trong chính sách, người đầu hơn rõ ràng, đúng người trong ca) thì tự chấm luôn kèm
 * Hoàn tác 8 giây; vùng xám hiện top 3 để chọn; còn lại hiện thẻ chạm "Chấm vào/ra" xác nhận. Mọi lượt vẫn có điểm và cờ `face_*`.
 * Cán bộ chấm cho nhiều người liên tiếp: thẻ người vừa chấm tự mất, người kế tiếp hiện ra ngay.
 */
export function FaceScan({
  site,
  shift,
  geo,
  onDone,
  onClose,
}: {
  site: BoardSite;
  shift: BoardShift;
  geo: Geo | null;
  onDone: () => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const alive = useRef(true);
  const [facing, setFacing] = useState<'user' | 'environment'>('environment');
  const [live, setLive] = useState(false);
  const [err, setErr] = useState('');
  const [cards, setCards] = useState<Card[]>([]);
  /** Lượt vừa chấm trong phiên quét: hiện thẻ nhân viên (ảnh, tên, trạng thái mới nhất). */
  const [done, setDone] = useState<
    Record<string, { kind: 'in' | 'out'; at?: string; queued?: boolean; early?: boolean }>
  >({});
  /** Popup hỏi "muốn ra sớm?" khi đã vào nhưng chưa tới giờ ra. */
  const [early, setEarly] = useState<{ employeeId: string; blob: Blob } | null>(null);
  const earlyRef = useRef(early);
  earlyRef.current = early;
  /** Mỗi người sau khi chấm/hủy được nghỉ 15 giây, tránh chấm lặp khi bảng ca chưa kịp cập nhật. */
  const cool = useRef<Record<string, number>>({});
  const cooling = (id: string) => Date.now() - (cool.current[id] ?? 0) < 15_000;
  /** Lượt vừa tự chấm, còn hoàn tác được vài giây. */
  const [undo, setUndo] = useState<Record<string, { eventId: string; until: number }>>({});
  const autoBusy = useRef(new Set<string>());
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [flash, setFlash] = useState<{ n: number } | null>(null);
  const [stat, setStat] = useState({ frames: 0, ms: 0, faces: 0 });
  const people = new Map(shift.people.map((p) => [p.employeeId, p]));
  const autoRef = useRef<(id: string, blob: Blob) => void>(() => undefined);

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  const start = useCallback(async (f: 'user' | 'environment') => {
    stop();
    setErr('');
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: f, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      stream.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play();
      }
      setLive(true);
    } catch {
      setLive(false);
      setErr('Không mở được camera. Cho phép dùng camera cho trang web rồi thử lại.');
    }
  }, []);

  // Mở màn quét là sau một lần chạm: mở sẵn âm thanh để tiếng beep phát được trên iOS.
  useEffect(() => primeBeep(), []);
  useEffect(() => {
    alive.current = true;
    void start(facing);
    return () => {
      alive.current = false;
      stop();
    };
  }, [facing, start]);

  // Vòng quét: tuần tự, khung sau chỉ gửi khi khung trước đã xong (mạng chậm không dồn hàng).
  useEffect(() => {
    if (!live) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const v = video.current;
      if (v && v.videoWidth > 0 && !document.hidden) {
        const k = 640 / Math.max(v.videoWidth, v.videoHeight);
        const c = document.createElement('canvas');
        c.width = Math.round(v.videoWidth * Math.min(1, k));
        c.height = Math.round(v.videoHeight * Math.min(1, k));
        c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
        const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.75));
        if (blob && alive.current) {
          try {
            const res = await apiFetch(`/api/attendance/sites/${site.id}/faces/match`, {
              method: 'POST',
              headers: { 'content-type': 'image/jpeg' },
              body: blob,
            });
            if (res.ok) {
              const d = (await res.json()) as MatchRes & { ms: number };
              const now = Date.now();
              setStat((s) => ({ frames: s.frames + 1, ms: d.ms, faces: d.faces.length }));
              setCards((prev) => {
                const next = new Map(
                  prev.filter((x) => now - x.seen < KEEP_MS).map((x) => [x.employeeId, x]),
                );
                for (const f of d.faces) {
                  const best = f.top[0];
                  if (!best || f.result === 'none' || cooling(best.employeeId) || earlyRef.current) continue;
                  // Điểm cao, đúng người trong ca: tự chấm luôn, không chờ xác nhận.
                  if (f.auto) {
                    autoRef.current(best.employeeId, blob);
                    continue;
                  }
                  if (!next.has(best.employeeId)) beep('ask');
                  next.set(best.employeeId, {
                    employeeId: best.employeeId,
                    top: f.top,
                    seen: now,
                    blob,
                    result: f.result === 'gray' ? 'gray' : 'match',
                  });
                }
                return [...next.values()];
              });
              setNote('');
            } else setNote(await readError(res));
          } catch {
            setNote('Mất kết nối, đang thử lại…');
          }
        }
      }
      if (alive.current) timer = setTimeout(() => void tick(), EVERY_MS);
    };
    timer = setTimeout(() => void tick(), 400);
    return () => clearTimeout(timer);
  }, [live, site.id]);

  // Dọn thẻ hết hạn kể cả khi không còn khung nào trả về.
  useEffect(() => {
    const t = setInterval(() => setCards((p) => p.filter((x) => Date.now() - x.seen < KEEP_MS)), 1000);
    return () => clearInterval(t);
  }, []);

  function action(
    p: BoardPerson | undefined,
  ): { kind: 'in' | 'out'; label: string; early?: boolean } | { why: string } {
    if (!p) return { why: 'Không có lịch ở ca này' };
    if (shift.locked) return { why: 'Ca đã khóa công' };
    if (p.absence === 'leave' || p.absence === 'absent' || p.absence === 'swapped')
      return { why: 'Đang báo nghỉ / đã đổi ca' };
    if (p.state === 'not_in')
      return (p.canCheckIn ?? shift.canCheckIn)
        ? { kind: 'in', label: 'Chấm vào' }
        : { why: 'Chưa tới khung giờ chấm vào' };
    // Đã vào, đang trong khung ra thì chấm ra; chưa tới giờ ra thì hỏi "ra sớm" rồi mới gửi.
    if (p.state === 'in')
      return shift.canCheckOut
        ? { kind: 'out', label: 'Chấm ra' }
        : { kind: 'out', label: 'Ra sớm', early: true };
    return { why: `Đã chấm đủ (ra ${hm(p.outAt)})` };
  }

  async function punch(card: Pick<Card, 'blob'>, employeeId: string, auto = false, earlyOk = false) {
    const p = people.get(employeeId);
    const a = action(p);
    if (!p || 'why' in a) {
      if (auto && 'why' in a) setNote(`${p?.fullName ?? 'Nhân viên'}: ${a.why}`);
      return;
    }
    if (a.early && !earlyOk) {
      beep('ask');
      setEarly({ employeeId, blob: card.blob });
      return;
    }
    setBusy(employeeId);
    const pos = (await getPosition(4000)) ?? geo;
    const r = await submitPunch(
      {
        idempotencyKey: newKey(),
        method: 'face',
        kind: a.kind,
        siteId: site.id,
        employeeId,
        rosterEntryId: p.rosterEntryId,
        ...(a.early ? { earlyOut: true } : {}),
        ...(pos ?? {}),
      },
      `${a.kind === 'in' ? 'Vào' : 'Ra'} · ${p.fullName} · ${site.name}`,
      card.blob,
    );
    setBusy(null);
    if (r.status === 'error') {
      beep('err');
      return setNote(r.message);
    }
    beep('ok');
    setFlash({ n: Date.now() });
    if (r.status === 'ok' && r.id)
      setUndo((u) => ({ ...u, [employeeId]: { eventId: r.id!, until: Date.now() + 8000 } }));
    cool.current[employeeId] = Date.now();
    setDone((d) => ({
      ...d,
      [employeeId]: {
        kind: a.kind,
        at: r.status === 'ok' ? r.at : undefined,
        queued: r.status === 'queued',
        early: a.early,
      },
    }));
    setCards((c) => c.filter((x) => x.employeeId !== employeeId));
    onDone();
  }

  autoRef.current = (employeeId, blob) => {
    if (autoBusy.current.has(employeeId) || cooling(employeeId) || earlyRef.current) return;
    autoBusy.current.add(employeeId);
    void punch({ blob }, employeeId, true).finally(() => autoBusy.current.delete(employeeId));
  };
  async function doUndo(employeeId: string) {
    const u = undo[employeeId];
    if (!u) return;
    const ok = await voidPunch(u.eventId);
    setUndo(({ [employeeId]: _x, ...rest }) => rest);
    // Hoàn tác xong thì chỉ chờ ~3 giây rồi cho nhận diện lại ngay (không phải đợi hết 15 giây).
    cool.current[employeeId] = Date.now() - 12_000;
    if (ok) {
      setDone(({ [employeeId]: _y, ...rest }) => rest);
      setNote('Đã hoàn tác lượt chấm.');
      onDone();
    } else setNote('Không hoàn tác được (ca đã khóa?).');
  }
  // Hết thời gian hoàn tác thì ẩn nút.
  useEffect(() => {
    const t = setInterval(
      () => setUndo((u) => Object.fromEntries(Object.entries(u).filter(([, v]) => v.until > Date.now()))),
      1000,
    );
    return () => clearInterval(t);
  }, []);
  const doneList = Object.entries(done).reverse();
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white" role="dialog" aria-modal>
      <header className="flex items-center gap-3 border-b border-[#f5b700]/40 bg-black px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <b className="block truncate text-[15px] tracking-wide">Chấm công khuôn mặt</b>
          <span className="block truncate text-[12px] text-white/60">
            {site.name} · {shift.shift.name} {shift.shift.startTime}–{shift.shift.endTime}
            {' · '}
            <span className="font-semibold text-[#ffd54a]">
              {shift.canCheckIn ? 'Đang chấm vào' : shift.canCheckOut ? 'Đang chấm ra' : 'Ngoài khung chấm'}
            </span>
          </span>
        </div>
        <button
          className="grid size-10 place-items-center rounded-full border border-white/20 bg-white/10"
          onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}
          aria-label="Đổi camera"
        >
          <SwitchCamera size={18} />
        </button>
        <button
          className="grid size-10 place-items-center rounded-full border border-white/20 bg-white/10"
          onClick={onClose}
          aria-label="Đóng"
        >
          <X size={18} />
        </button>
      </header>
      <div className="px-3 pt-3">
        <div
          className={`fx-finder relative aspect-[4/3] max-h-[42dvh] w-full overflow-hidden rounded-2xl bg-neutral-900 ${stat.faces > 0 ? 'hit' : ''}`}
        >
          <video
            ref={video}
            playsInline
            muted
            className={`h-full w-full object-cover ${facing === 'user' ? '-scale-x-100' : ''}`}
          />
          {live ? <span className="fx-scanline" aria-hidden /> : null}
          {flash ? <span key={flash.n} className="fx-flash" aria-hidden /> : null}
          <i className="fx-corner tl" />
          <i className="fx-corner tr" />
          <i className="fx-corner bl" />
          <i className="fx-corner br" />
          {!live ? (
            <p className="absolute inset-0 grid place-items-center px-4 text-center text-[13px] text-white/70">
              {err || 'Đang mở camera…'}
            </p>
          ) : null}
          <span className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/65 px-3.5 py-1.5 text-[12px] font-semibold backdrop-blur">
            <i
              className={`size-2 rounded-full ${stat.faces > 0 ? 'bg-emerald-400' : 'animate-pulse bg-[#f5b700]'}`}
            />
            {stat.faces > 0 ? `Phát hiện ${stat.faces} khuôn mặt` : 'Đang quét · hướng camera vào mặt'}
          </span>
        </div>
      </div>
      {early ? (
        <div
          className="fixed inset-0 z-[60] grid place-items-center bg-black/70 p-6"
          role="alertdialog"
          aria-modal
        >
          <div className="w-full max-w-[340px] space-y-3 rounded-xl bg-neutral-800 p-4 text-center">
            <Avatar
              siteId={site.id}
              employeeId={early.employeeId}
              name={people.get(early.employeeId)?.fullName ?? ''}
              hasPhoto={people.get(early.employeeId)?.hasPhoto ?? false}
              size={64}
            />
            <p className="text-[15px] font-bold">
              {people.get(early.employeeId)?.fullName ?? 'Nhân viên'} muốn ra sớm?
            </p>
            <p className="text-xs text-white/60">
              Chưa tới giờ chấm ra ({shift.shift.endTime}). Xác nhận thì lượt ra được ghi nhận và gắn cờ ra
              sớm.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                className="btn"
                onClick={() => {
                  cool.current[early.employeeId] = Date.now();
                  setEarly(null);
                }}
              >
                Không
              </button>
              <button
                className="btn btn-accent"
                disabled={busy !== null}
                onClick={() => {
                  const e = early;
                  setEarly(null);
                  void punch({ blob: e.blob }, e.employeeId, false, true);
                }}
              >
                Xác nhận
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <div className="flex-1 space-y-2 overflow-y-auto px-3 pt-4 pb-6">
        <div className="mb-1 flex items-center gap-2">
          <ListChecks size={18} className="text-[#ffd54a]" />
          <h2 className="text-[14px] font-extrabold tracking-wide">Danh sách quét</h2>
          <span className="ml-auto flex items-center gap-2 text-[11.5px] font-semibold">
            {cards.length > 0 ? (
              <span className="rounded-full bg-[#f5b700]/20 px-2 py-0.5 text-[#ffd54a]">
                {cards.length} chờ xác nhận
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-emerald-300">
              <CheckCircle2 size={12} /> {doneList.length} đã chấm
            </span>
          </span>
        </div>
        {note ? <p className="text-xs text-amber-300">{note}</p> : null}
        {cards.length === 0 && doneList.length === 0 ? (
          <p className="pt-4 text-center text-[13px] text-white/60">
            Chưa có ai trong danh sách. Đứng cách 40–80 cm, mặt đủ sáng: nhận ra ai thì thẻ người đó hiện ở
            đây.
          </p>
        ) : null}
        {cards.map((c) => {
          const first = c.top[0]!;
          const gray = c.result === 'gray';
          const cand = gray ? c.top.filter((t) => t.verdict !== 'mismatch') : [first];
          return (
            <div key={c.employeeId} className="rounded-xl border border-white/10 bg-white/10 p-3 text-[13px]">
              {gray ? <p className="mb-2 text-xs text-amber-300">Gần giống, chọn đúng người:</p> : null}
              {cand.map((t) => {
                const p = people.get(t.employeeId);
                const a = action(p);
                return (
                  <div key={t.employeeId} className="mb-2 flex items-center gap-3 last:mb-0">
                    <Avatar
                      siteId={site.id}
                      employeeId={t.employeeId}
                      name={t.fullName}
                      hasPhoto={p?.hasPhoto ?? false}
                      size={44}
                    />
                    <div className="min-w-0 flex-1">
                      <b className="block truncate text-[14px]">{t.fullName}</b>
                      <span className="text-xs text-white/60">
                        điểm {t.score.toFixed(2)} · {'why' in a ? a.why : 'sẵn sàng'}
                      </span>
                    </div>
                    {'kind' in a ? (
                      <button
                        className="btn btn-accent !px-4 !py-2"
                        disabled={busy !== null}
                        onClick={() => void punch(c, t.employeeId)}
                      >
                        {busy === t.employeeId ? '…' : a.label}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          );
        })}
        {doneList.map(([id, d]) => {
          const p = people.get(id);
          return (
            <div
              key={id}
              className="fx-slidein flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/15 p-3 text-[13px]"
            >
              <Avatar
                siteId={site.id}
                employeeId={id}
                name={p?.fullName ?? ''}
                hasPhoto={p?.hasPhoto ?? false}
                size={52}
              />
              <div className="min-w-0 flex-1">
                <b className="block truncate text-[15px]">{p?.fullName ?? 'Nhân viên'}</b>
                <span className="block text-emerald-300">
                  {d.kind === 'in' ? 'Đã chấm vào' : d.early ? 'Đã chấm ra sớm' : 'Đã chấm ra'}
                  {d.at ? ` lúc ${hm(d.at)}` : ''}
                  {d.queued ? ' (chờ gửi khi có mạng)' : ''}
                </span>
                <span className="text-xs text-white/60">
                  {shift.shift.name} {shift.shift.startTime}–{shift.shift.endTime}
                </span>
              </div>
              {undo[id] ? (
                <button className="btn !px-3" onClick={() => void doUndo(id)}>
                  Hoàn tác
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
