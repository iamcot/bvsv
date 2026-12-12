'use client';

import { useEffect, useRef, useState } from 'react';
import { cropRect, PORTRAIT_OUT } from '@bvsv/shared';

/**
 * Chụp ảnh chân dung tỉ lệ 3x4: khung camera 3:4 có vòng hướng dẫn, sau khi chụp (hoặc chọn ảnh từ máy)
 * cho kéo/phóng to để cắt đúng 3x4, xuất JPEG 600x800.
 */
export function PortraitCapture({
  onDone,
  onCancel,
  facing: facing0 = 'environment',
  doneLabel = 'Dùng ảnh này',
}: {
  onDone: (b: Blob) => void;
  onCancel?: () => void;
  facing?: 'user' | 'environment';
  doneLabel?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [facing, setFacing] = useState(facing0);
  const [live, setLive] = useState(false);
  const [err, setErr] = useState('');
  const [src, setSrc] = useState<ImageBitmap | null>(null);
  const [zoom, setZoom] = useState(1);
  const [c, setC] = useState({ x: 0.5, y: 0.5 });
  const W = 300;
  const H = 400;

  function stop() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setLive(false);
  }
  async function start(f = facing) {
    stop();
    setErr('');
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: f, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      stream.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play();
      }
      setLive(true);
    } catch {
      setErr('Không mở được camera trực tiếp. Dùng nút "Chụp bằng camera máy" bên dưới.');
    }
  }
  useEffect(() => {
    void start();
    return stop;
  }, []);

  async function take(bmp: ImageBitmap) {
    stop();
    setZoom(1);
    setC({ x: 0.5, y: 0.5 });
    setSrc(bmp);
  }
  async function snap() {
    const v = video.current;
    if (!v) return;
    await take(await createImageBitmap(v));
  }

  useEffect(() => {
    const cv = canvas.current;
    if (!src || !cv) return;
    const r = cropRect(src.width, src.height, zoom, c.x, c.y);
    cv.getContext('2d')!.drawImage(src, r.sx, r.sy, r.sw, r.sh, 0, 0, W, H);
  }, [src, zoom, c]);

  function onMove(e: React.PointerEvent) {
    if (!drag.current || !src) return;
    const r = cropRect(src.width, src.height, zoom, c.x, c.y);
    const dx = (e.clientX - drag.current.x) / W;
    const dy = (e.clientY - drag.current.y) / H;
    drag.current = { x: e.clientX, y: e.clientY };
    setC((p) => ({
      x: Math.min(1, Math.max(0, p.x - (dx * r.sw) / src.width)),
      y: Math.min(1, Math.max(0, p.y - (dy * r.sh) / src.height)),
    }));
  }
  function confirm() {
    if (!src) return;
    const r = cropRect(src.width, src.height, zoom, c.x, c.y);
    const out = document.createElement('canvas');
    out.width = PORTRAIT_OUT.w;
    out.height = PORTRAIT_OUT.h;
    out.getContext('2d')!.drawImage(src, r.sx, r.sy, r.sw, r.sh, 0, 0, out.width, out.height);
    out.toBlob((b) => b && onDone(b), 'image/jpeg', 0.9);
  }

  return (
    <div className="space-y-2">
      <div className="relative mx-auto aspect-[3/4] w-full max-w-[300px] overflow-hidden rounded-md bg-black">
        {src ? (
          <canvas
            ref={canvas}
            width={W}
            height={H}
            className="h-full w-full touch-none"
            onPointerDown={(e) => {
              drag.current = { x: e.clientX, y: e.clientY };
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={onMove}
            onPointerUp={() => (drag.current = null)}
          />
        ) : (
          <video
            ref={video}
            playsInline
            muted
            className={`h-full w-full object-cover ${facing === 'user' ? '-scale-x-100' : ''} ${live ? '' : 'hidden'}`}
          />
        )}
        {!src && !live ? (
          <p className="absolute inset-0 grid place-items-center px-4 text-center text-[13px] text-white/70">
            {err || 'Đang mở camera…'}
          </p>
        ) : null}
        {/* Vòng hướng dẫn: đầu và vai nằm trong khung, mặt ở giữa. */}
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="h-[58%] w-[52%] rounded-[50%] border-2 border-dashed border-white/80" />
        </div>
      </div>

      {src ? (
        <>
          <label className="mx-auto flex max-w-[300px] items-center gap-2 text-xs text-muted">
            Phóng to
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1"
            />
          </label>
          <p className="text-center text-xs text-muted">Kéo ảnh để đặt mặt vào giữa vòng. Tỉ lệ 3x4.</p>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn flex-1"
              onClick={() => {
                setSrc(null);
                void start();
              }}
            >
              Chụp lại
            </button>
            <button type="button" className="btn btn-accent flex-1" onClick={confirm}>
              {doneLabel}
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          {live ? (
            <>
              <button type="button" className="btn btn-accent flex-1" onClick={() => void snap()}>
                Chụp
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const f = facing === 'user' ? 'environment' : 'user';
                  setFacing(f);
                  void start(f);
                }}
              >
                Đổi camera
              </button>
            </>
          ) : (
            <button type="button" className="btn flex-1" onClick={() => void start()}>
              Mở camera
            </button>
          )}
          <label className="btn flex-1 cursor-pointer text-center">
            Chụp bằng camera máy
            <input
              type="file"
              accept="image/*"
              capture={facing}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void createImageBitmap(f, { imageOrientation: 'from-image' }).then(take);
              }}
            />
          </label>
          {onCancel ? (
            <button type="button" className="btn w-full" onClick={onCancel}>
              Hủy
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
