'use client';

import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

/** Vẽ mã QR từ chuỗi (ảnh PNG data URL, tạo ở trình duyệt, không gửi nội dung đi đâu). */
export function QrImage({ value, size = 160 }: { value: string; size?: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    void QRCode.toDataURL(value, { margin: 1, width: size * 2, errorCorrectionLevel: 'M' }).then((u) => {
      if (alive) setSrc(u);
    });
    return () => {
      alive = false;
    };
  }, [value, size]);
  return src ? (
    <img src={src} alt="Mã QR thẻ" width={size} height={size} />
  ) : (
    <div style={{ width: size, height: size }} />
  );
}
