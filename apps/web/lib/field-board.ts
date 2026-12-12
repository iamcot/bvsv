'use client';

/** Kiểu dữ liệu bảng ca (GET /attendance/sites/:id/board) và tiện ích cho trang trực ca. */

export type BoardSite = {
  id: string;
  name: string;
  code: string;
  isSingleGuard: boolean;
  lat: number | null;
  lng: number | null;
  radiusM: number;
};
export type BoardPost = {
  postId: string | null;
  name: string;
  required: number | null;
  rostered: number;
  checkedIn: number;
  gap: number | null;
};
export type BoardPerson = {
  rosterEntryId: string;
  employeeId: string;
  fullName: string;
  postId: string | null;
  source: 'plan' | 'dispatch' | 'swap';
  absence: 'leave' | 'absent' | 'swapped' | null;
  absenceNote: string | null;
  hasPhoto: boolean;
  /** Khoảng cách (m) khi lượt vào/ra gần nhất ở ngoài bán kính mục tiêu. */
  outOfRangeM: number | null;
  /** Khung chấm vào riêng (người điều động/trực thay được chấm lúc tới). */
  canCheckIn?: boolean;
  /** Người đến do điều động/trực thay. */
  arrival?: boolean;
  state: 'not_in' | 'in' | 'out';
  /** Id lượt vào/ra gốc (null nếu là lượt điều chỉnh) để hoàn tác chấm nhầm. */
  inEventId?: string | null;
  outEventId?: string | null;
  inAt: string | null;
  outAt: string | null;
};
export type BoardShift = {
  workDate: string;
  shift: { id: string; name: string; startTime: string; endTime: string };
  canCheckIn: boolean;
  canCheckOut: boolean;
  locked: boolean;
  posts: BoardPost[];
  people: BoardPerson[];
  /** Biên chế của mục tiêu chưa có lịch ca này (gợi ý xếp ca). */
  unrostered?: { employeeId: string; fullName: string; hasPhoto: boolean; postId: string | null }[];
  staffRequest?: {
    id: string;
    status: 'open' | 'acknowledged' | 'resolved' | 'dismissed';
    expected: number | null;
    assigned: number;
    note: string | null;
  } | null;
};
export type Board = { site: BoardSite; serverNow: string; shifts: BoardShift[] };

/** Quét QR tạm tắt cho đỡ rối (12/12/2026). Bật lại: đặt NEXT_PUBLIC_FIELD_QR=1 rồi build lại. */
export const QR_ENABLED = process.env.NEXT_PUBLIC_FIELD_QR === '1';

/** Phương thức chấm mặc định của cán bộ, lưu trên trình duyệt. */
export type PunchMethod = 'manual' | 'face' | 'qr' | 'remote';
export const METHOD_LABEL: Record<PunchMethod, string> = {
  manual: 'Thủ công',
  face: 'Khuôn mặt',
  qr: 'QR',
  remote: 'Từ xa',
};
const METHOD_KEY = 'bvsv.field.method';
export function loadMethod(): PunchMethod {
  if (typeof localStorage === 'undefined') return 'manual';
  const v = localStorage.getItem(METHOD_KEY);
  if (v === 'qr' && !QR_ENABLED) return 'manual';
  return v === 'face' || v === 'qr' || v === 'remote' || v === 'manual' ? v : 'manual';
}
export const saveMethod = (m: PunchMethod) => localStorage.setItem(METHOD_KEY, m);

export const hm = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Ho_Chi_Minh',
      })
    : '';

/** Khoảng cách (mét) giữa hai tọa độ, công thức haversine (giống phía máy chủ). */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export type GeoCheck =
  | { kind: 'unknown' }
  | { kind: 'no_site_geo' }
  | { kind: 'ok'; distance: number; radius: number; accuracy: number }
  | { kind: 'far'; distance: number; radius: number; accuracy: number };

export function checkGeo(
  site: BoardSite | undefined,
  pos: { lat: number; lng: number; gpsAccuracyM: number } | null,
): GeoCheck {
  if (!pos || !site) return { kind: 'unknown' };
  if (site.lat === null || site.lng === null) return { kind: 'no_site_geo' };
  const d = Math.round(distanceM(pos, { lat: site.lat, lng: site.lng }));
  return {
    kind: d > site.radiusM ? 'far' : 'ok',
    distance: d,
    radius: site.radiusM,
    accuracy: pos.gpsAccuracyM,
  };
}

/** Trạng thái hiển thị của một người trong ca. */
export type Status = 'swapped' | 'leave' | 'absent' | 'not_in' | 'in' | 'out';
export function statusOf(p: BoardPerson): Status {
  if (p.absence === 'swapped') return 'swapped';
  if (p.state !== 'not_in') return p.state;
  if (p.absence === 'leave' || p.absence === 'absent') return p.absence;
  return 'not_in';
}
export const STATUS_LABEL: Record<Status, string> = {
  swapped: 'Đã đổi ca',
  leave: 'Nghỉ có phép',
  absent: 'Nghỉ không phép',
  not_in: 'Chưa vào',
  in: 'Đang trực',
  out: 'Đã ra',
};

export function apiErrorCode(body: unknown): string | undefined {
  return typeof body === 'object' && body && 'code' in body
    ? String((body as { code: unknown }).code)
    : undefined;
}
