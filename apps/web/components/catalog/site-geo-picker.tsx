'use client';

import { MapPin } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  geocodeAddress,
  GOOGLE_MAP_ID,
  GOOGLE_MAPS_KEY,
  loadGoogleMaps,
  MAPS_AUTH_EVENT,
  MAPS_AUTH_MESSAGE,
  mapsAuthFailed,
  mapsErrorMessage,
} from '../../lib/google-maps';

/**
 * Lấy tọa độ mục tiêu từ địa chỉ (Google Geocoding) và xem trên bản đồ: kéo ghim để chỉnh, vòng tròn là bán kính chấm công.
 * Không có khóa Google thì không hiện gì (nhập tay vĩ độ/kinh độ).
 */
export function SiteGeoPicker({
  address,
  lat,
  lng,
  radiusM,
  onChange,
}: {
  address: string;
  lat: number | null;
  lng: number | null;
  radiusM: number;
  onChange: (p: { lat: number; lng: number }) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const marker = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const circle = useRef<google.maps.Circle | null>(null);
  const change = useRef(onChange);
  change.current = onChange;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState(() => (mapsAuthFailed() ? MAPS_AUTH_MESSAGE() : ''));
  // Lỗi khóa Google có thể đến muộn (sau khi bản đồ đã vẽ): hiện thành thông báo trên giao diện.
  useEffect(() => {
    const on = () => setError(MAPS_AUTH_MESSAGE());
    window.addEventListener(MAPS_AUTH_EVENT, on);
    return () => window.removeEventListener(MAPS_AUTH_EVENT, on);
  }, []);
  const has = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);

  // Vẽ / cập nhật bản đồ khi đã có tọa độ.
  useEffect(() => {
    if (!GOOGLE_MAPS_KEY || !has || !box.current) return;
    let alive = true;
    void (async () => {
      try {
        await loadGoogleMaps();
        const pos = { lat: lat!, lng: lng! };
        if (!map.current) {
          const { Map, Circle } = (await google.maps.importLibrary('maps')) as google.maps.MapsLibrary;
          const { AdvancedMarkerElement } = (await google.maps.importLibrary(
            'marker',
          )) as google.maps.MarkerLibrary;
          if (!alive || !box.current) return;
          map.current = new Map(box.current, {
            center: pos,
            zoom: 17,
            mapId: GOOGLE_MAP_ID,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: false,
            gestureHandling: 'cooperative',
          });
          marker.current = new AdvancedMarkerElement({ map: map.current, position: pos, gmpDraggable: true });
          marker.current.addListener('dragend', () => {
            const p = marker.current?.position;
            if (!p) return;
            const ll =
              p instanceof google.maps.LatLng ? p.toJSON() : { lat: Number(p.lat), lng: Number(p.lng) };
            change.current({ lat: round(ll.lat), lng: round(ll.lng) });
          });
          circle.current = new Circle({
            map: map.current,
            center: pos,
            radius: radiusM,
            strokeColor: '#b88a00',
            strokeWeight: 1.5,
            fillColor: '#e6b800',
            fillOpacity: 0.15,
            clickable: false,
          });
        } else {
          marker.current!.position = pos;
          circle.current!.setCenter(pos);
          circle.current!.setRadius(radiusM);
          map.current.panTo(pos);
        }
      } catch (e) {
        if (alive) setError(mapsErrorMessage(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [has, lat, lng, radiusM]);

  if (!GOOGLE_MAPS_KEY) return null;

  async function lookup() {
    setBusy(true);
    setMsg('');
    setError('');
    try {
      const r = await geocodeAddress(address.trim());
      if (!r) setMsg('Google không tìm thấy địa chỉ này. Thử ghi rõ hơn (số nhà, phường, quận, tỉnh).');
      else {
        onChange({ lat: round(r.lat), lng: round(r.lng) });
        setMsg(`Theo Google: ${r.formatted}. Kéo ghim trên bản đồ nếu cần chỉnh cho đúng cổng.`);
      }
    } catch (e) {
      setError(mapsErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 sm:col-span-2">
      <button
        type="button"
        className="btn"
        disabled={busy || address.trim().length < 5}
        onClick={() => void lookup()}
      >
        <MapPin size={15} /> {busy ? 'Đang tìm…' : 'Lấy tọa độ từ địa chỉ'}
      </button>
      {msg ? <p className="text-xs text-muted">{msg}</p> : null}
      {error ? (
        <p role="alert" className="rounded-md bg-red-100 px-3 py-2 text-[13px] text-red-800">
          {error}
        </p>
      ) : null}
      {has && !error ? (
        <div ref={box} className="h-56 w-full overflow-hidden rounded-md border border-[var(--c-line)]" />
      ) : null}
    </div>
  );
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;
