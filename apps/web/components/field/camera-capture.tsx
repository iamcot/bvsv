'use client';

import { useEffect, useRef, useState } from 'react';
import { downscale } from '../../lib/punch';

/** Chụp ảnh khuôn mặt bằng camera trước. Không mở được camera trực tiếp thì dùng ô chọn ảnh (mở camera máy). */
export function CameraCapture({
  onCapture,
  facing = 'user',
}: {
  onCapture: (b: Blob | null) => void;
  facing?: 'user' | 'environment';
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [live, setLive] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [err, setErr] = useState('');

  async function start() {
    setErr('');
    setPreview(null);
    onCapture(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
      stream.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play();
      }
      setLive(true);
    } catch {
      setErr('Không mở được camera trực tiếp. Dùng nút bên dưới để chụp bằng camera máy.');
    }
  }
  function stop() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setLive(false);
  }
  useEffect(() => {
    void start();
    return stop;
  }, []);

  async function done(blob: Blob) {
    const small = await downscale(blob);
    setPreview(URL.createObjectURL(small));
    onCapture(small);
    stop();
  }
  function snap() {
    const v = video.current;
    if (!v) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    c.toBlob((b) => b && void done(b), 'image/jpeg', 0.9);
  }

  return (
    <div className="space-y-2">
      <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-black">
        <video
          ref={video}
          playsInline
          muted
          className={`h-full w-full object-cover ${live ? '' : 'hidden'}`}
        />
        {preview ? <img src={preview} alt="Ảnh vừa chụp" className="h-full w-full object-cover" /> : null}
        {!live && !preview ? (
          <p className="grid h-full place-items-center px-4 text-center text-[13px] text-white/70">
            {err || 'Đang mở camera…'}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {live ? (
          <button type="button" className="btn btn-accent flex-1" onClick={snap}>
            Chụp ảnh
          </button>
        ) : (
          <button type="button" className="btn flex-1" onClick={() => void start()}>
            {preview ? 'Chụp lại' : 'Mở camera'}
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
              if (f) void done(f);
            }}
          />
        </label>
      </div>
    </div>
  );
}
