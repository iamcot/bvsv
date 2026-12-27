'use client';

import { useEffect, useRef, useState } from 'react';
import { GOOGLE_MAP_ID, GOOGLE_MAPS_KEY, loadGoogleMaps, mapsErrorMessage } from '../../lib/google-maps';
import { useApi } from '../../lib/use-api';

type Point = { lat: number; lng: number };
type Location = {
  position: Point | null;
  gpsAccuracyM: number | null;
  distanceM: number | null;
  radiusM: number | null;
  placeName: string | null;
  placeNote: string | null;
  workplace: (Point & { name: string; address: string }) | null;
};

export const distanceText = (m: number) =>
  m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`;

/** Bản đồ hai ghim: chỗ chấm và nơi làm việc, kèm vòng cự ly cho phép. */
function TwoPointMap({
  at,
  work,
  radiusM,
}: {
  at: Point;
  work: Location['workplace'];
  radiusM: number | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        await loadGoogleMaps();
        const { Map, Circle } = (await google.maps.importLibrary('maps')) as google.maps.MapsLibrary;
        const { AdvancedMarkerElement, PinElement } = (await google.maps.importLibrary(
          'marker',
        )) as google.maps.MarkerLibrary;
        if (!alive || !box.current) return;
        const map = new Map(box.current, {
          center: at,
          zoom: 16,
          mapId: GOOGLE_MAP_ID,
          mapTypeControl: false,
          streetViewControl: false,
          gestureHandling: 'cooperative',
        });
        new AdvancedMarkerElement({ map, position: at, title: 'Chỗ chấm công' });
        if (work) {
          const pin = new PinElement({ background: '#1677ff', borderColor: '#0b4fbf', glyphColor: '#fff' });
          new AdvancedMarkerElement({ map, position: work, title: 'Nơi làm việc', content: pin.element });
          if (radiusM)
            new Circle({
              map,
              center: work,
              radius: radiusM,
              strokeColor: '#1677ff',
              strokeWeight: 1,
              fillColor: '#1677ff',
              fillOpacity: 0.08,
              clickable: false,
            });
          const bounds = new google.maps.LatLngBounds();
          bounds.extend(at);
          bounds.extend(work);
          map.fitBounds(bounds, 48);
          // Hai điểm sát nhau thì đừng phóng quá gần.
          google.maps.event.addListenerOnce(map, 'idle', () => {
            if ((map.getZoom() ?? 0) > 17) map.setZoom(17);
          });
        }
      } catch (e) {
        if (alive) setError(mapsErrorMessage(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [at, work, radiusM]);
  return error ? (
    <p className="text-[12.5px] text-red-700">{error}</p>
  ) : (
    <div ref={box} className="h-64 w-full overflow-hidden rounded-md border border-[var(--c-line)]" />
  );
}

export function PunchLocation({ punchId }: { punchId: string }) {
  const res = useApi<Location>(`/api/staff-attendance/punches/${punchId}/location`);
  const d = res.data;
  if (!d) return <p className="text-muted text-[13px]">{res.error || 'Đang lấy vị trí…'}</p>;
  if (!d.position)
    return <p className="text-muted text-[13px]">Lượt chấm này không có GPS nên không xem được vị trí.</p>;
  const { lat, lng } = d.position;
  const at = `${lat},${lng}`;
  return (
    <div className="space-y-2 text-[13px]">
      <div>
        <b>{d.placeName ?? `${lat.toFixed(6)}, ${lng.toFixed(6)}`}</b>
        <div className="text-muted">
          {d.placeName ? `${lat.toFixed(6)}, ${lng.toFixed(6)} · ` : ''}
          {d.gpsAccuracyM !== null ? `sai số GPS khoảng ${Math.round(d.gpsAccuracyM)} m` : ''}
        </div>
        {d.placeNote ? <div className="text-amber-700">{d.placeNote}</div> : null}
      </div>
      <div>
        {d.workplace ? (
          <>
            {d.distanceM !== null ? (
              <b
                className={d.radiusM !== null && d.distanceM > d.radiusM ? 'text-red-700' : 'text-green-700'}
              >
                Cách nơi làm việc {distanceText(d.distanceM)}
                {d.radiusM !== null ? ` (cho phép ${distanceText(d.radiusM)})` : ''}
              </b>
            ) : null}
            <div className="text-muted">
              Nơi làm việc: {d.workplace.name}
              {d.workplace.address ? `, ${d.workplace.address}` : ''}
            </div>
          </>
        ) : (
          <span className="text-muted">Đơn vị chưa khai nơi làm việc nên chưa so được khoảng cách.</span>
        )}
      </div>
      {GOOGLE_MAPS_KEY ? <TwoPointMap at={d.position} work={d.workplace} radiusM={d.radiusM} /> : null}
      <div className="flex flex-wrap gap-4">
        <a href={`https://www.google.com/maps/search/?api=1&query=${at}`} target="_blank" rel="noreferrer">
          Mở Google Maps
        </a>
        {d.workplace ? (
          <a
            href={`https://www.google.com/maps/dir/?api=1&origin=${d.workplace.lat},${d.workplace.lng}&destination=${at}`}
            target="_blank"
            rel="noreferrer"
          >
            Đường đi từ nơi làm việc
          </a>
        ) : null}
      </div>
    </div>
  );
}
