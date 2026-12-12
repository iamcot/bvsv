'use client';

import { useEffect, useRef, useState } from 'react';
import { beep, primeBeep } from '../../lib/beep';

type Sector = 'front' | 'left' | 'right' | 'up' | 'down';
const ORDER: Sector[] = ['front', 'left', 'right', 'up', 'down'];
const HINT: Record<Sector, string> = {
  front: 'Nhìn thẳng vào camera',
  left: 'Từ từ quay mặt sang trái',
  right: 'Từ từ quay mặt sang phải',
  up: 'Ngẩng mặt lên một chút',
  down: 'Cúi mặt xuống một chút',
};
/** Số khung liên tiếp đúng góc mới chụp (khoảng 0,4 giây), tránh chụp lúc đang quay. */
const HOLD_FRAMES = 6;
/** Ảnh gửi lên: cạnh dài tối đa 640px JPEG, khoảng 40–80 KB. */
const SEND_MAX = 640;

type Pt = { x: number; y: number };
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Góc mặt ước lượng từ 478 điểm: yaw (+ = mặt quay về bên trái màn hình), pitch tương đối so với lúc nhìn thẳng. */
function pose(l: Pt[]) {
  const eyeL = l[33]!;
  const eyeR = l[263]!;
  const nose = l[1]!;
  const chin = l[152]!;
  const em = mid(eyeL, eyeR);
  const w = Math.abs(eyeR.x - eyeL.x) || 1;
  const h = Math.abs(chin.y - em.y) || 1;
  return { yaw: (em.x - nose.x) / w, pitchRatio: (nose.y - em.y) / h, faceH: h };
}

function sectorOf(yaw: number, pitchRatio: number, base: number): Sector | null {
  if (yaw > 0.2) return 'left';
  if (yaw < -0.2) return 'right';
  if (Math.abs(yaw) > 0.1) return null;
  if (pitchRatio < base - 0.08) return 'up';
  if (pitchRatio > base + 0.08) return 'down';
  if (Math.abs(pitchRatio - base) < 0.04) return 'front';
  return null;
}

/**
 * Đăng ký khuôn mặt kiểu quét góc: camera trước, vòng tròn tô dần khi người dùng quay mặt các hướng.
 * Nhận diện góc chạy ngay trên điện thoại (MediaPipe, WASM tự phục vụ); chỉ khung đạt góc được nén 640px và gửi
 * lên máy chủ (một ảnh mỗi góc, mỗi ảnh thành một mẫu). Lỗi tải mô hình/camera thì gọi `onUnsupported`.
 */
export function FaceEnrollScan({
  slots,
  have = 0,
  max = 5,
  upload,
  onDone,
  onCancel,
  onUnsupported,
}: {
  /** Số ảnh mẫu còn được thêm (tối đa 5). */
  slots: number;
  /** Số ảnh mẫu đã có và tối đa, hiện ngay trong màn quét. */
  have?: number;
  max?: number;
  /** Gửi một ảnh; trả `null` khi lưu được, hoặc thông báo lỗi. */
  upload: (blob: Blob, angle: Sector) => Promise<string | null>;
  onDone: (saved: number) => void;
  onCancel: () => void;
  onUnsupported: (why: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const targets = ORDER.slice(0, Math.max(1, Math.min(5, slots)));
  const [done, setDone] = useState<Sector[]>([]);
  const [hint, setHint] = useState('Đang nạp công cụ nhận diện…');
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState('');
  const doneRef = useRef<Sector[]>([]);
  const busyRef = useRef(false);

  useEffect(() => primeBeep(), []);
  useEffect(() => {
    let alive = true;
    let raf = 0;
    let stream: MediaStream | null = null;
    let landmarker: {
      detectForVideo(v: HTMLVideoElement, t: number): { faceLandmarks: Pt[][] };
      close(): void;
    } | null = null;
    let hold: { s: Sector | null; n: number } = { s: null, n: 0 };
    let base = 0.45;
    let lastT = 0;

    const nextTarget = () => targets.find((t) => !doneRef.current.includes(t));

    async function capture(s: Sector) {
      const v = video.current!;
      const k = Math.min(1, SEND_MAX / Math.max(v.videoWidth, v.videoHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(v.videoWidth * k);
      c.height = Math.round(v.videoHeight * k);
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.8));
      if (!blob) return;
      busyRef.current = true;
      setHint('Đang lưu…');
      const e = await upload(blob, s);
      busyRef.current = false;
      if (!alive) return;
      if (e) {
        setErr(e);
        hold = { s: null, n: 0 };
        return;
      }
      setErr('');
      doneRef.current = [...doneRef.current, s];
      setDone(doneRef.current);
      beep('ok');
      if (s === 'front') base = lastBase;
      if (!nextTarget()) onDone(doneRef.current.length);
    }
    let lastBase = 0.45;

    function loop(t: number) {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      const v = video.current;
      if (!v || !landmarker || v.readyState < 2 || busyRef.current || t - lastT < 60) return;
      lastT = t;
      const want = nextTarget();
      if (!want) return;
      const res = landmarker.detectForVideo(v, t);
      const l = res.faceLandmarks[0];
      if (!l || res.faceLandmarks.length > 1) {
        setHint(
          res.faceLandmarks.length > 1 ? 'Chỉ một người trong khung hình' : 'Đưa mặt vào giữa khung hình',
        );
        hold = { s: null, n: 0 };
        return;
      }
      const p = pose(l);
      if (p.faceH < 0.12) {
        setHint('Đưa máy lại gần hơn');
        hold = { s: null, n: 0 };
        return;
      }
      // Ảnh thẳng đầu tiên cũng là mốc để tính ngẩng/cúi.
      if (want === 'front') lastBase = p.pitchRatio;
      const s = sectorOf(p.yaw, p.pitchRatio, want === 'front' ? p.pitchRatio : base);
      setHint(HINT[want]);
      hold = s === want ? { s, n: hold.s === s ? hold.n + 1 : 1 } : { s: null, n: 0 };
      if (hold.n >= HOLD_FRAMES) void capture(want);
    }

    (async () => {
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks('/mediapipe');
        const make = (delegate: 'GPU' | 'CPU') =>
          vision.FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate },
            runningMode: 'VIDEO',
            numFaces: 2,
          });
        // GPU nhanh hơn trên điện thoại; máy không hỗ trợ thì chạy CPU.
        landmarker = (await make('GPU').catch(() => make('CPU'))) as unknown as typeof landmarker;
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!alive) return;
        video.current!.srcObject = stream;
        await video.current!.play();
        setReady(true);
        setHint(HINT.front);
        raf = requestAnimationFrame(loop);
      } catch (e) {
        if (alive) onUnsupported(e instanceof Error ? e.message : 'Không mở được camera hoặc mô hình');
      }
    })();

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      landmarker?.close();
    };
  }, []);

  const pct = Math.round((done.length / targets.length) * 100);
  const on = (s: Sector) => done.includes(s);
  // Vòng ngoài: 4 cung (trên = ngẩng, phải, dưới = cúi, trái), tâm = nhìn thẳng.
  const arc = (a0: number, a1: number) => {
    const r = 46;
    const pt = (a: number) => [
      50 + r * Math.sin((a * Math.PI) / 180),
      50 - r * Math.cos((a * Math.PI) / 180),
    ];
    const [x0, y0] = pt(a0);
    const [x1, y1] = pt(a1);
    return `M${x0},${y0} A${r},${r} 0 0 1 ${x1},${y1}`;
  };
  const cls = (s: Sector) =>
    on(s) ? 'stroke-emerald-400' : targets.includes(s) ? 'stroke-white/35' : 'stroke-transparent';

  return (
    <div className="space-y-2">
      <div className="relative mx-auto aspect-square w-full max-w-[340px]">
        <div className="absolute inset-[7%] overflow-hidden rounded-full bg-black">
          {!ready ? (
            <div
              role="status"
              className="absolute inset-0 z-10 grid place-items-center bg-black/80 px-6 text-center text-white"
            >
              <div>
                <div className="mx-auto mb-3 size-10 animate-spin rounded-full border-4 border-white/25 border-t-amber-400" />
                <p className="text-[13px] font-semibold">Đang nạp công cụ nhận diện…</p>
                <p className="mt-1 text-[11px] text-white/60">Lần đầu có thể mất vài giây</p>
              </div>
            </div>
          ) : null}
          <video ref={video} playsInline muted className="h-full w-full -scale-x-100 object-cover" />
        </div>
        <svg
          viewBox="0 0 100 100"
          className="pointer-events-none absolute inset-0"
          fill="none"
          strokeWidth="2.4"
          strokeLinecap="round"
        >
          <path d={arc(-40, 40)} className={cls('up')} />
          <path d={arc(50, 130)} className={cls('right')} />
          <path d={arc(140, 220)} className={cls('down')} />
          <path d={arc(230, 310)} className={cls('left')} />
          <circle
            cx="50"
            cy="50"
            r="2.2"
            className={on('front') ? 'fill-emerald-400' : 'fill-white/50'}
            stroke="none"
          />
        </svg>
        <div className="absolute inset-x-0 -bottom-1 text-center">
          <span className="rounded-full bg-black/70 px-3 py-1 text-[13px] font-bold text-white">{pct}%</span>
        </div>
      </div>
      <p className="text-center text-xs text-muted">
        Ảnh mẫu: {have + done.length}/{max}
      </p>
      <p className="text-center text-[14px] font-semibold">{ready ? hint : 'Chuẩn bị camera và mô hình…'}</p>
      {err ? <p className="note-bad rounded-md px-3 py-2 text-xs">{err}</p> : null}
      <button className="btn w-full" onClick={onCancel}>
        Hủy
      </button>
    </div>
  );
}
