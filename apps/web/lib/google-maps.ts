'use client';

/**
 * Google Maps JavaScript API, nạp một lần và chỉ khi cần (cách làm giống anylearn).
 * Khóa công khai (ra trình duyệt) nên phải hạn chế trong Google Cloud: HTTP referrer = tên miền của mình,
 * API = Maps JavaScript API + Geocoding API.
 */
export const GOOGLE_MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? '';
export const GOOGLE_MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAP_ID || 'DEMO_MAP_ID';

const LOAD_TIMEOUT_MS = 15000;
let loading: Promise<void> | null = null;

function ready(): boolean {
  return typeof window.google?.maps?.importLibrary === 'function';
}

/** Chỉ resolve khi `importLibrary` thật sự có (sự kiện `load` của script chưa đủ: khóa bị từ chối vẫn bắn `load`). */
export function loadGoogleMaps(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (!GOOGLE_MAPS_KEY) return Promise.reject(new Error('Chưa cấu hình NEXT_PUBLIC_GOOGLE_MAPS_KEY'));
  if (ready()) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    let settled = false;
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      clearInterval(poll);
      clearTimeout(timer);
      script.remove();
      loading = null;
      reject(new Error(message));
    };
    const succeed = () => {
      if (settled) return;
      settled = true;
      clearInterval(poll);
      clearTimeout(timer);
      resolve();
    };
    // Google gọi hàm này khi khóa bị từ chối (referrer, chưa bật API, chưa bật thanh toán).
    (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () =>
      fail('Khóa Google Maps bị từ chối');
    const poll = setInterval(() => {
      if (ready()) succeed();
    }, 50);
    const timer = setTimeout(() => fail('Quá thời gian tải Google Maps'), LOAD_TIMEOUT_MS);
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_KEY)}&loading=async&language=vi&region=VN&v=weekly`;
    script.async = true;
    script.onerror = () => fail('Không tải được Google Maps');
    document.head.appendChild(script);
  });
  return loading;
}

/** Địa chỉ → tọa độ bằng Geocoding (ưu tiên Việt Nam). null khi không tìm thấy. */
export async function geocodeAddress(
  address: string,
): Promise<{ lat: number; lng: number; formatted: string } | null> {
  await loadGoogleMaps();
  const { Geocoder } = (await google.maps.importLibrary('geocoding')) as google.maps.GeocodingLibrary;
  try {
    const { results } = await new Geocoder().geocode({
      address,
      region: 'vn',
      componentRestrictions: { country: 'VN' },
    });
    const r = results[0];
    if (!r) return null;
    return { lat: r.geometry.location.lat(), lng: r.geometry.location.lng(), formatted: r.formatted_address };
  } catch (e) {
    if ((e as { code?: string }).code === 'ZERO_RESULTS') return null;
    throw e;
  }
}
