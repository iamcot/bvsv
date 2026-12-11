'use client';

import { useEffect, useRef, useState } from 'react';

/** Thẻ QR chỉ chứa token: `BVSV:<token>` hoặc `<token>` trần. */
export function parseQrToken(data: string): string | null {
  const s = data.trim();
  const m = /^bvsv:(.+)$/i.exec(s);
  const token = (m ? m[1]! : s).trim();
  return /^[A-Za-z0-9_-]{4,64}$/.test(token) ? token : null;
}

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

/** Quét QR bằng camera sau (BarcodeDetector). Trình duyệt không hỗ trợ thì nhập mã in trên thẻ. */
export function QrScanner({ onToken }: { onToken: (t: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [manual, setManual] = useState('');
  const [msg, setMsg] = useState('');
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector })
      .BarcodeDetector;
    if (!BD || !navigator.mediaDevices) {
      setMsg('Trình duyệt này chưa hỗ trợ quét QR trực tiếp. Hãy nhập mã in trên thẻ.');
      return;
    }
    let alive = true;
    let stream: MediaStream | null = null;
    const det = new BD({ formats: ['qr_code'] });
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (!alive || !video.current) return stream.getTracks().forEach((t) => t.stop());
        video.current.srcObject = stream;
        await video.current.play();
        setScanning(true);
        while (alive) {
          const codes = await det.detect(video.current).catch(() => []);
          const t = codes.map((c) => parseQrToken(c.rawValue)).find(Boolean);
          if (t) return onToken(t);
          await new Promise((r) => setTimeout(r, 300));
        }
      } catch {
        setMsg('Không mở được camera. Hãy nhập mã in trên thẻ.');
      }
    })();
    return () => {
      alive = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="space-y-2">
      <div className={`aspect-square overflow-hidden rounded-md bg-black ${scanning ? '' : 'hidden'}`}>
        <video ref={video} playsInline muted className="h-full w-full object-cover" />
      </div>
      {msg ? <p className="text-[13px] text-muted">{msg}</p> : null}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const t = parseQrToken(manual);
          if (t) onToken(t);
          else setMsg('Mã không hợp lệ (4–64 ký tự chữ và số).');
        }}
      >
        <input
          className="input flex-1"
          placeholder="Hoặc nhập mã thẻ"
          value={manual}
          onChange={(e) => setManual(e.target.value)}
        />
        <button className="btn">Dùng mã</button>
      </form>
    </div>
  );
}
