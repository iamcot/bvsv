'use client';

import { CheckCircle2, ListChecks, SwitchCamera, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { apiFetch } from '../../lib/auth';
import { beep, primeBeep } from '../../lib/beep';
import { CameraCapture } from './camera-capture';

type Scan = { face: boolean; enrolled: boolean; matched: boolean };

const EVERY_MS = 1200;
/** Số khung thấy mặt mà không khớp trước khi cho chấm kèm ghi chú (không bao giờ chặn chấm công). */
const MISS_LIMIT = 6;

/**
 * Quét tự nhận cho chính mình, cùng giao diện với màn chấm hộ (`FaceScan`): camera mở sẵn, nhận ra là chấm
 * luôn, không phải bấm chụp.
 * Chưa có ảnh mẫu đã duyệt thì thấy khuôn mặt là chấm (lượt chấm mang ghi chú "chưa đối chiếu").
 */
export function SelfFaceScan({
  title,
  subtitle,
  name,
  result,
  confirm,
  busy,
  onPhoto,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  name: string;
  /** Kết quả lượt chấm vừa gửi, hiện ngay trong màn quét. */
  result: { ok: boolean; text: string } | null;
  /** Có giá trị thì nhận ra xong còn hỏi lại (ra sớm, chấm ra lần nữa) trước khi ghi. */
  confirm: string | null;
  busy: boolean;
  onPhoto: (photo: Blob) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [live, setLive] = useState(false);
  const [manual, setManual] = useState(false);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  /** Đã lấy được khung để chấm thì ngừng quét; "Quét lại" tăng `run`. */
  const [captured, setCaptured] = useState(false);
  const stopped = useRef(false);
  const [run, setRun] = useState(0);
  // Giữ tên lượt lúc mở: chấm xong không đổi ngay sang lượt kế.
  const [label] = useState(title);
  const [note, setNote] = useState('Đưa khuôn mặt vào khung');
  const [seen, setSeen] = useState(false);
  /** Khung cuối chưa khớp: cho người dùng tự chấm, quản lý kiểm tra sau. */
  const [unsure, setUnsure] = useState<Blob | null>(null);
  const [asking, setAsking] = useState<Blob | null>(null);
  const send = useRef(onPhoto);
  send.current = onPhoto;
  const ask = useRef(confirm);
  ask.current = confirm;

  useEffect(() => primeBeep(), []);
  useEffect(() => {
    if (manual) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let stream: MediaStream | undefined;
    let misses = 0;

    const found = (photo: Blob) => {
      stopped.current = true;
      setCaptured(true);
      beep('ok');
      if (ask.current) setAsking(photo);
      else send.current(photo);
    };
    const tick = async () => {
      const v = video.current;
      if (v && v.videoWidth > 0 && !document.hidden && !stopped.current) {
        const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(v.videoWidth * k);
        c.height = Math.round(v.videoHeight * k);
        c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
        const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.8));
        if (blob && alive) {
          try {
            const res = await apiFetch('/api/staff-attendance/me/face/scan', {
              method: 'POST',
              headers: { 'content-type': 'image/jpeg' },
              body: blob,
            });
            if (!alive) return;
            if (!res.ok) return setManual(true); // dịch vụ nhận diện không sẵn sàng
            const d = (await res.json()) as Scan;
            setSeen(d.face);
            if (d.face && (d.matched || !d.enrolled)) return found(blob);
            if (d.face && ++misses >= MISS_LIMIT) setUnsure(blob);
            setNote(d.face ? 'Đang đối chiếu, giữ yên mặt' : 'Đưa khuôn mặt vào khung');
          } catch {
            setNote('Mất kết nối, đang thử lại…');
          }
        }
      }
      if (alive) timer = setTimeout(() => void tick(), EVERY_MS);
    };

    void (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
        if (!alive) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play();
        }
        setLive(true);
        timer = setTimeout(() => void tick(), 400);
      } catch {
        if (alive) setManual(true);
      }
    })();
    return () => {
      alive = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [manual, facing, run]);

  function retry() {
    stopped.current = false;
    setCaptured(false);
    setAsking(null);
    setUnsure(null);
    setRun((n) => n + 1);
  }
  function punch(photo: Blob) {
    stopped.current = true;
    setCaptured(true);
    setAsking(null);
    setUnsure(null);
    onPhoto(photo);
  }
  const round = 'grid size-10 place-items-center rounded-full border border-white/20 bg-white/10';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
    >
      <header className="flex items-center gap-3 border-b border-[#f5b700]/40 bg-black px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <b className="block truncate text-[15px] tracking-wide">Chấm công khuôn mặt</b>
          <span className="block truncate text-[12px] text-white/60">
            {subtitle}
            {' · '}
            <span className="font-semibold text-[#ffd54a]">{label}</span>
          </span>
        </div>
        <button
          type="button"
          className={round}
          aria-label="Đổi camera"
          onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}
        >
          <SwitchCamera size={18} />
        </button>
        <button type="button" className={round} aria-label="Đóng" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      <div className="px-3 pt-3">
        {manual ? (
          <div className="space-y-2">
            <p className="text-[13px] text-amber-300">Không quét tự động được, hãy chụp ảnh để chấm.</p>
            {result?.ok ? null : <CameraCapture onCapture={(b) => b && punch(b)} />}
          </div>
        ) : (
          <div
            className={`fx-finder relative aspect-[4/3] max-h-[42dvh] w-full overflow-hidden rounded-2xl bg-neutral-900 ${seen ? 'hit' : ''}`}
          >
            <video
              ref={video}
              playsInline
              muted
              className={`h-full w-full object-cover ${facing === 'user' ? '-scale-x-100' : ''}`}
            />
            {live && !captured ? <span className="fx-scanline" aria-hidden /> : null}
            <i className="fx-corner tl" />
            <i className="fx-corner tr" />
            <i className="fx-corner bl" />
            <i className="fx-corner br" />
            <span
              className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/65 px-3.5 py-1.5 text-[12px] font-semibold whitespace-nowrap backdrop-blur"
              role="status"
            >
              <i
                className={`size-2 rounded-full ${seen ? 'bg-emerald-400' : 'animate-pulse bg-[#f5b700]'}`}
              />
              {busy ? 'Đang chấm…' : captured ? 'Đã nhận diện' : live ? note : 'Đang mở camera…'}
            </span>
          </div>
        )}
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto px-3 pt-4 pb-6">
        <div className="mb-1 flex items-center gap-2">
          <ListChecks size={18} className="text-[#ffd54a]" />
          <h2 className="text-[14px] font-extrabold tracking-wide">Chấm cho tôi</h2>
        </div>
        {asking ? (
          <div className="space-y-2 rounded-xl border border-white/10 bg-white/10 p-3 text-center">
            <p className="text-[15px] font-bold">{confirm}</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn" onClick={onClose}>
                Không
              </button>
              <button type="button" className="btn btn-accent" disabled={busy} onClick={() => punch(asking)}>
                Xác nhận
              </button>
            </div>
          </div>
        ) : null}
        {result ? (
          <div
            className={`fx-slidein flex items-center gap-3 rounded-xl border p-3 text-[13px] ${result.ok ? 'border-emerald-500/30 bg-emerald-500/15' : 'border-amber-500/30 bg-amber-500/15'}`}
          >
            {result.ok ? <CheckCircle2 size={28} className="shrink-0 text-emerald-300" /> : null}
            <div className="min-w-0 flex-1">
              <b className="block truncate text-[15px]">{name}</b>
              <span className={result.ok ? 'text-emerald-300' : 'text-amber-300'}>{result.text}</span>
            </div>
            {result.ok ? null : (
              <button type="button" className="btn !px-3" onClick={retry}>
                Quét lại
              </button>
            )}
          </div>
        ) : !captured && !manual ? (
          <p className="pt-2 text-center text-[13px] text-white/60">
            Đứng cách 40–80 cm, mặt đủ sáng: nhận ra là chấm ngay.
          </p>
        ) : null}
        {unsure && !captured && !manual ? (
          <button type="button" className="btn w-full" disabled={busy} onClick={() => punch(unsure)}>
            Chưa nhận ra: vẫn chấm, quản lý kiểm tra sau
          </button>
        ) : null}
        {children}
      </div>
    </div>
  );
}
