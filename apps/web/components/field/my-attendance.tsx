'use client';

import { STAFF_FLAG_LABEL, vnMinutes } from '@bvsv/shared';
import { MapPin, ScanFace, X } from 'lucide-react';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { apiFetch } from '../../lib/auth';
import { distanceM, hm } from '../../lib/field-board';
import { getPosition, newKey, type Geo } from '../../lib/punch';
import { GeoPermission, useGeoGranted } from './geo-permission';
import { SelfFaceScan } from './self-face-scan';
import { readError, useApi } from '../../lib/use-api';
import { FaceEnrollScan } from './face-enroll-scan';
import { MyFace } from './my-face';
import { PortraitCapture } from './portrait-capture';

type Day = {
  date: string;
  in: { at: string; flags: string[] } | null;
  out: { at: string; flags: string[] } | null;
  flags: string[];
  workUnits: number;
};
type Me =
  | { linked: false }
  | {
      linked: true;
      fullName: string;
      today: Day;
      week: Day[];
      method: 'face' | 'button';
      startTime: string;
      endTime: string;
      radiusM: number;
      allowOutside: boolean;
      workplace: { name: string; lat: number; lng: number } | null;
      face: 'ok' | 'pending' | 'none' | 'rejected';
      faceAvailable: boolean;
    };

const dist = (m: number) =>
  m >= 1000 ? `${(m / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km` : `${m} m`;
const weekdayLabel = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 'CN' : `T${d + 1}`;
};

async function postImage(path: string, blob: Blob) {
  const res = await apiFetch(path, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob });
  if (!res.ok) throw new Error(await readError(res));
  return (await res.json()) as { photoKey?: string };
}

export type SelfHandle = { start: () => void };
export type SelfInfo = { linked: false } | { linked: true; verb: string; method: 'face' | 'button' };

/**
 * "Chấm công của tôi": trạng thái hôm nay và nút chấm vào / ra cho chính người đăng nhập.
 * `others` = người này còn chấm hộ người khác: thẻ thu gọn sau khi đã vào và có dải phân cách bên dưới.
 */
export function MyAttendance({
  others,
  handle,
  onInfo,
}: {
  others: boolean;
  /** Cho nút tròn giữa thanh tab mở lượt chấm của chính mình. */
  handle?: Ref<SelfHandle>;
  onInfo?: (info: SelfInfo) => void;
}) {
  const res = useApi<Me>('/api/staff-attendance/me');
  const me = res.data;
  const [geo, setGeo] = useState<Geo | null>(null);
  const [geoTried, setGeoTried] = useState(false);
  const [sheet, setSheet] = useState<'punch' | 'face' | 'manage' | null>(null);
  const [busy, setBusy] = useState(false);
  /** Máy không chạy được quét góc thì quay về chụp một ảnh. */
  const [noScan, setNoScan] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [now, setNow] = useState(() => new Date());
  // Giữ cùng khóa khi gửi lại một lượt chưa thành công, tránh ghi trùng.
  const key = useRef<string | null>(null);
  useGeoGranted(setGeo);

  useEffect(() => {
    const locate = () =>
      void getPosition().then((p) => {
        if (p) setGeo(p);
        setGeoTried(true);
      });
    const refresh = () => {
      setNow(new Date());
      res.reload();
    };
    locate();
    const a = setInterval(() => setNow(new Date()), 10_000);
    const b = setInterval(locate, 60_000);
    window.addEventListener('bvsv-refresh', refresh);
    return () => {
      clearInterval(a);
      clearInterval(b);
      window.removeEventListener('bvsv-refresh', refresh);
    };
  }, [res.reload]);

  const linked = me ? me.linked : undefined;
  const method = me?.linked ? me.method : 'face';
  const kind: 'in' | 'out' = me?.linked && me.today.in ? 'out' : 'in';
  const verb = kind === 'in' ? 'Chấm vào' : me?.linked && me.today.out ? 'Chấm ra lại' : 'Chấm ra';

  async function punch(photo?: Blob) {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const pos = (await getPosition()) ?? geo;
      const photoKey = photo
        ? (await postImage('/api/staff-attendance/me/photo', photo)).photoKey
        : undefined;
      key.current ??= newKey();
      const r = await apiFetch('/api/staff-attendance/me/punch', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ idempotencyKey: key.current, kind, photoKey, ...(pos ?? {}) }),
      });
      if (!r.ok) throw new Error(await readError(r));
      const done = (await r.json()) as { at: string; flags: string[] };
      key.current = null;
      const notes = done.flags.map((f) => STAFF_FLAG_LABEL[f] ?? f).join(', ');
      setMsg({
        ok: true,
        text: `Đã ${kind === 'in' ? 'chấm vào' : 'chấm ra'} lúc ${hm(done.at)}.${notes ? ` Ghi chú cho quản lý: ${notes}.` : ''}`,
      });
    } catch (e) {
      setMsg({
        ok: false,
        text: e instanceof TypeError ? 'Mất mạng, chưa chấm được. Thử lại.' : (e as Error).message,
      });
    }
    setBusy(false);
    res.reload();
  }

  function openScan() {
    setMsg(null);
    setSheet('punch');
  }
  useImperativeHandle(handle, () => ({
    start: () => (method === 'face' ? openScan() : void punch()),
  }));
  useEffect(() => {
    if (linked !== undefined) onInfo?.(linked ? { linked, verb, method } : { linked });
  }, [linked, verb, method, onInfo]);

  if (!me) return res.error ? <p className="note-warn px-3 py-2 text-[13px]">{res.error}</p> : null;
  if (!me.linked)
    return (
      <p className="note-warn px-3 py-2 text-[13px]">
        Chưa có nút tự chấm công vì tài khoản này chưa gắn với hồ sơ nhân viên đang làm việc. Quản trị vào Tài
        khoản, chọn tài khoản, mục “Nhân viên liên kết” để gắn.
      </p>
    );

  const { today } = me;
  const meters = geo && me.workplace ? Math.round(distanceM(geo, me.workplace)) : null;
  const far = meters !== null && meters > me.radiusM;

  /** Một ảnh của màn quét góc; trả thông báo lỗi để màn quét hiện. */
  async function enrollAngle(photo: Blob, angle: string) {
    try {
      await postImage(`/api/staff-attendance/me/face?angle=${angle}`, photo);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }
  function closeEnroll() {
    setSheet(null);
    res.reload();
  }

  async function enroll(photo: Blob) {
    setBusy(true);
    try {
      await postImage('/api/staff-attendance/me/face', photo);
      setMsg({ ok: true, text: 'Đã gửi ảnh, chờ Hành chính duyệt. Trong lúc chờ bạn vẫn chấm được.' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
    setSheet(null);
    setBusy(false);
    res.reload();
  }

  const status = today.out
    ? { text: 'Đã chấm ra', cls: 'ok' }
    : today.in
      ? { text: 'Đang làm việc', cls: 'ok' }
      : { text: 'Chưa chấm vào', cls: 'gap' };
  const note = (p: Day['in'], fallback: string) =>
    !p ? fallback : p.flags.length ? p.flags.map((f) => STAFF_FLAG_LABEL[f] ?? f).join(', ') : 'Đã ghi nhận';
  const slot = (label: string, p: Day['in'], fallback: string) => (
    <div
      className="flex-1 rounded-2xl px-3 py-2.5"
      style={{ background: p ? 'var(--fx-okbg)' : 'color-mix(in srgb, var(--fx-line) 55%, transparent)' }}
    >
      <span className="block text-[12px] font-bold text-[color:var(--fx-mut)]">{label}</span>
      <b className="block text-[24px] leading-tight">{p ? hm(p.at) : '--:--'}</b>
      <span className="block text-[11.5px] font-semibold text-[color:var(--fx-mut)]">
        {note(p, fallback)}
      </span>
    </div>
  );
  const button = (
    <button
      type="button"
      disabled={busy}
      className="fx-gold-btn flex w-full items-center justify-center gap-2 !min-h-[56px] !rounded-2xl !text-[17px]"
      onClick={() => (me.method === 'face' ? openScan() : void punch())}
    >
      {me.method === 'face' ? <ScanFace size={24} /> : null}
      {busy ? 'Đang chấm…' : me.method === 'face' ? `${verb} bằng khuôn mặt` : verb}
    </button>
  );
  const geoBox = (
    <div
      className="flex items-center gap-2.5 rounded-2xl px-3 py-2.5"
      style={{ background: far ? 'var(--fx-badbg)' : 'var(--fx-okbg)' }}
    >
      <MapPin size={20} className={far ? 'text-[color:var(--fx-bad)]' : 'text-[color:var(--fx-ok)]'} />
      <div className="text-[12.5px] leading-snug">
        <b className="block text-[13px]">
          {!geo
            ? geoTried
              ? 'Chưa định vị được, hãy bật GPS'
              : 'Đang định vị…'
            : !me.workplace
              ? 'Chưa khai nơi làm việc'
              : far
                ? me.allowOutside
                  ? 'Ngoài phạm vi, vẫn chấm được'
                  : 'Ngoài phạm vi, không chấm được'
                : 'Trong phạm vi'}
        </b>
        {meters !== null && me.workplace
          ? `Cách ${me.workplace.name} ${dist(meters)} (cho phép ${dist(me.radiusM)})`
          : null}
      </div>
    </div>
  );

  const geoLine = (
    <div className="space-y-2">
      {geoBox}
      {geo ? null : <GeoPermission tried={geoTried} />}
    </div>
  );

  // Tuần hiện tại: Thứ Hai đến Chủ nhật (Chủ nhật chỉ hiện khi có chấm).
  const monday = new Date(`${today.date}T00:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(monday.getTime() + i * 86400_000).toISOString().slice(0, 10);
    return { date, day: me.week.find((d) => d.date === date) };
  }).filter((x, i) => i < 6 || x.day?.in || x.day?.out);
  const compact = others && Boolean(today.in);

  return (
    <div className="space-y-3">
      {msg ? (
        <p className={`${msg.ok ? 'note-ok' : 'note-warn'} px-3 py-2 text-[13px]`} role="status">
          {msg.text}
        </p>
      ) : null}
      <section className="glass space-y-3 p-4" aria-label="Chấm công của tôi">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-extrabold">Chấm công của tôi</h2>
            <p className="text-[12.5px] text-muted">
              {weekdayLabel(today.date)}, {today.date.slice(8)}/{today.date.slice(5, 7)} · {me.startTime}–
              {me.endTime}
            </p>
          </div>
          <span className={`fx-zone-count whitespace-nowrap ${status.cls === 'gap' ? 'gap' : ''}`}>
            {status.text}
          </span>
        </div>
        {compact ? (
          <div className="flex items-center gap-3">
            <p className="flex-1 text-[13px]">
              <b className="block">
                Vào {hm(today.in!.at)}
                {today.out ? ` · Ra ${hm(today.out.at)}` : ''}
              </b>
              <span className="text-muted">
                {today.flags.length
                  ? today.flags.map((f) => STAFF_FLAG_LABEL[f] ?? f).join(', ')
                  : `Giờ ra ${me.endTime}`}
              </span>
            </p>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => (me.method === 'face' ? openScan() : void punch())}
            >
              {verb}
            </button>
          </div>
        ) : (
          <>
            <div className="text-center text-[52px] leading-none font-extrabold">{hm(now.toISOString())}</div>
            <div className="flex gap-2.5">
              {slot('Giờ vào', today.in, `Trước ${me.startTime}`)}
              {slot('Giờ ra', today.out, `Từ ${me.endTime}`)}
            </div>
            {geoLine}
            {button}
          </>
        )}
        {me.faceAvailable ? (
          <button
            type="button"
            className="btn flex w-full items-center justify-center gap-2"
            onClick={() => setSheet('manage')}
          >
            <ScanFace size={18} />
            Khuôn mặt của tôi
            <span className="text-[12px] text-muted">
              {me.face === 'ok'
                ? 'Đã đăng ký'
                : me.face === 'pending'
                  ? 'Chờ duyệt'
                  : me.face === 'rejected'
                    ? 'Bị từ chối'
                    : 'Chưa đăng ký'}
            </span>
          </button>
        ) : null}
      </section>

      {!others ? (
        <section aria-label="Tuần này">
          <h2 className="mb-2 text-[13px] font-bold">Tuần này</h2>
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${week.length}, minmax(0, 1fr))` }}
          >
            {week.map(({ date, day }) => (
              <div
                key={date}
                className="rounded-xl py-2 text-center"
                style={{
                  background: day?.in
                    ? day.flags.length
                      ? 'color-mix(in srgb, var(--fx-gold) 22%, transparent)'
                      : 'var(--fx-okbg)'
                    : 'color-mix(in srgb, var(--fx-line) 55%, transparent)',
                }}
              >
                <b className="block text-[12px]">{weekdayLabel(date)}</b>
                <span className="block text-[11px] font-bold">{day?.in ? hm(day.in.at) : '—'}</span>
              </div>
            ))}
          </div>
          <p className="mt-1.5 text-[11.5px] text-muted">Giờ vào mỗi ngày. Ô vàng là ngày có ghi chú.</p>
        </section>
      ) : (
        <div className="flex items-center gap-2.5 pt-1">
          <span className="h-px flex-1 bg-[var(--fx-line)]" />
          <h2 className="text-[12px] font-bold tracking-wide text-[color:var(--fx-mut)]">
            CHẤM CHO NGƯỜI KHÁC
          </h2>
          <span className="h-px flex-1 bg-[var(--fx-line)]" />
        </div>
      )}

      {sheet === 'punch' ? (
        <SelfFaceScan
          title={verb}
          subtitle={`${me.startTime}–${me.endTime}`}
          name={me.fullName}
          result={msg}
          // Đã vào rồi thì quét nhận ra chưa ghi ngay, tránh chấm ra nhầm.
          confirm={
            kind === 'in'
              ? null
              : today.out
                ? 'Bạn muốn chấm ra lại?'
                : vnMinutes(now) < Number(me.endTime.slice(0, 2)) * 60 + Number(me.endTime.slice(3))
                  ? `Chưa tới ${me.endTime}. Bạn muốn ra sớm?`
                  : null
          }
          busy={busy}
          onPhoto={(b) => void punch(b)}
          onClose={() => setSheet(null)}
        >
          {geo ? null : <GeoPermission tried={geoTried} />}
        </SelfFaceScan>
      ) : null}
      {sheet === 'manage' ? (
        <MyFace
          onScan={() => {
            setMsg(null);
            setSheet('face');
          }}
          onClose={() => setSheet(null)}
          onChanged={res.reload}
        />
      ) : null}
      {sheet === 'face' ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Đăng ký khuôn mặt"
          className="fixed inset-0 z-50 overflow-y-auto bg-[var(--fx-bg)] p-4"
        >
          <div className="mx-auto max-w-[420px] space-y-3">
            <div className="flex items-center">
              <h2 className="flex-1 text-[17px] font-extrabold">Đăng ký khuôn mặt</h2>
              <button type="button" className="btn !px-2" aria-label="Đóng" onClick={() => setSheet(null)}>
                <X size={20} />
              </button>
            </div>
            {noScan ? (
              <>
                <p className="text-[12.5px] text-muted">Máy không quét góc được ({noScan}), chụp một ảnh.</p>
                <PortraitCapture
                  facing="user"
                  doneLabel={busy ? 'Đang gửi…' : 'Gửi ảnh này'}
                  onDone={(b) => void enroll(b)}
                  onCancel={() => setSheet(null)}
                />
              </>
            ) : (
              <FaceEnrollScan
                slots={5}
                upload={enrollAngle}
                onDone={() => {
                  setMsg({
                    ok: true,
                    text: 'Đã gửi ảnh, chờ Hành chính duyệt. Trong lúc chờ bạn vẫn chấm được.',
                  });
                  closeEnroll();
                }}
                onCancel={closeEnroll}
                onUnsupported={setNoScan}
              />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
