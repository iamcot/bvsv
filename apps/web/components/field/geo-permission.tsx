'use client';

import { useEffect, useState } from 'react';
import { requestPosition, type Geo } from '../../lib/punch';

/** Báo vị trí vừa xin được cho mọi cảnh báo trên trang. */
const GEO_EVENT = 'bvsv-geo';

export function useGeoGranted(onGeo: (geo: Geo) => void) {
  useEffect(() => {
    const on = (e: Event) => onGeo((e as CustomEvent<Geo>).detail);
    window.addEventListener(GEO_EVENT, on);
    return () => window.removeEventListener(GEO_EVENT, on);
  }, [onGeo]);
}

/**
 * Nút xin quyền vị trí, đặt ngay dưới cảnh báo khi chưa lấy được vị trí. Trình duyệt đã chặn thì không hỏi
 * lại được, nên hiện cách bật trong cài đặt.
 */
export function GeoPermission({ tried }: { tried: boolean }) {
  const [state, setState] = useState<PermissionState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let status: PermissionStatus | undefined;
    let live = true;
    void navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((s) => {
        if (!live) return;
        status = s;
        setState(s.state);
        s.onchange = () => setState(s.state);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      if (status) status.onchange = null;
    };
  }, []);

  // Đang chờ lượt định vị đầu tiên của quyền đã cấp thì chưa hiện gì.
  if (!tried && state !== 'prompt' && state !== 'denied') return null;

  async function ask() {
    setBusy(true);
    const p = await requestPosition();
    setBusy(false);
    if (p === 'denied') setState('denied');
    else if (p) window.dispatchEvent(new CustomEvent(GEO_EVENT, { detail: p }));
  }

  return (
    <div className="space-y-1.5">
      <button type="button" className="btn w-full" disabled={busy} onClick={() => void ask()}>
        {busy ? 'Đang định vị…' : state === 'granted' ? 'Thử định vị lại' : 'Cho phép truy cập vị trí'}
      </button>
      {state === 'denied' ? (
        <p className="px-1 text-[12px] text-muted">
          Trình duyệt đang chặn vị trí. iPhone: vào Cài đặt › Quyền riêng tư &amp; Bảo mật › Dịch vụ định vị,
          bật lên và cho phép “Trang web Safari”. Android: bấm biểu tượng cạnh thanh địa chỉ › Quyền › Vị trí
          › Cho phép. Sau đó tải lại trang.
        </p>
      ) : null}
    </div>
  );
}
