'use client';

import { MapPin } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/auth';
import { readError } from '../../lib/use-api';
import {
  GOOGLE_MAP_ID,
  GOOGLE_MAPS_KEY,
  loadGoogleMaps,
  MAPS_AUTH_EVENT,
  MAPS_AUTH_MESSAGE,
  mapsAuthFailed,
  mapsErrorMessage,
} from '../../lib/google-maps';

type Suggestion = { placeId: string; text: string; secondary: string | null };

/**
 * Tìm địa chỉ mục tiêu bằng Google Places (gọi qua máy chủ, khóa `GOOGLE_MAPS_API_KEY`, như anylearn) để lấy tọa độ,
 * rồi xem trên bản đồ (Maps JS, khóa `NEXT_PUBLIC_GOOGLE_MAPS_KEY`): kéo ghim để chỉnh, vòng tròn là bán kính chấm công.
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
  const [items, setItems] = useState<Suggestion[] | null>(null);
  const session = useRef('');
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

  async function get<T>(path: string): Promise<T | null> {
    try {
      const res = await apiFetch(path);
      if (!res.ok) {
        setError(await readError(res));
        return null;
      }
      return (await res.json()) as T;
    } catch {
      setError('Không kết nối được máy chủ.');
      return null;
    }
  }

  async function lookup() {
    setBusy(true);
    setMsg('');
    setError('');
    session.current = crypto.randomUUID();
    const r = await get<{ items: Suggestion[] }>(
      `/api/geo/places?q=${encodeURIComponent(address.trim())}&sessionToken=${session.current}`,
    );
    setBusy(false);
    if (!r) return setItems(null);
    setItems(r.items);
    if (!r.items.length)
      setMsg('Google không tìm thấy địa chỉ này. Thử ghi rõ hơn (số nhà, phường, quận, tỉnh).');
  }

  async function choose(s: Suggestion) {
    setBusy(true);
    setError('');
    const p = await get<{ lat: number; lng: number; address: string }>(
      `/api/geo/places/${encodeURIComponent(s.placeId)}?sessionToken=${session.current}`,
    );
    setBusy(false);
    if (!p) return;
    setItems(null);
    onChange({ lat: round(p.lat), lng: round(p.lng) });
    setMsg(
      `Theo Google: ${p.address}.${GOOGLE_MAPS_KEY ? ' Kéo ghim trên bản đồ nếu cần chỉnh cho đúng cổng.' : ''}`,
    );
  }

  return (
    <div className="space-y-2 sm:col-span-2">
      <button
        type="button"
        className="btn"
        disabled={busy || address.trim().length < 5}
        onClick={() => void lookup()}
      >
        <MapPin size={15} /> {busy ? 'Đang tìm…' : 'Tìm địa chỉ trên Google để lấy tọa độ'}
      </button>
      {items && items.length ? (
        <ul className="max-h-56 overflow-y-auto rounded-md border border-[var(--c-line)] bg-surface text-[14px]">
          {items.map((s) => (
            <li key={s.placeId}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-brand-500/15"
                onClick={() => void choose(s)}
              >
                <b>{s.text}</b>
                {s.secondary ? <span className="text-muted"> · {s.secondary}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {msg ? <p className="text-xs text-muted">{msg}</p> : null}
      {error ? (
        <p role="alert" className="rounded-md bg-red-100 px-3 py-2 text-[14px] text-red-800">
          {error}
        </p>
      ) : null}
      {has && GOOGLE_MAPS_KEY && !mapsAuthFailed() ? (
        <div ref={box} className="h-56 w-full overflow-hidden rounded-md border border-[var(--c-line)]" />
      ) : null}
    </div>
  );
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;
