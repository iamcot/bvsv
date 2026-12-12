import { useApi } from './use-api';

export type AlertItem = {
  id: string;
  kind: string;
  siteId: string | null;
  /** Tên mục tiêu do API trả kèm (không phụ thuộc danh sách mục tiêu tải ở client). */
  siteName?: string | null;
  postId: string | null;
  employeeId: string | null;
  workDate: string;
  shiftTemplateId?: string | null;
  expected: number | null;
  actual: number | null;
  missing: number | null;
  level: number;
  status: 'open' | 'acknowledged' | 'resolved' | 'dismissed';
  openedAt: string;
  ackAt: string | null;
  resolvedAt: string | null;
  resolution: { reason?: string; auto?: boolean; dispatchId?: string; dispatchIds?: string[] } | null;
  gapMinutes: number;
  note?: string | null;
};

export const ALERT_KIND: Record<string, string> = {
  post_gap: 'Thủng vị trí',
  missing_checkout: 'Thiếu chấm ra sau khóa',
  double_checkin: 'Chấm trùng',
  out_of_geofence: 'Ngoài bán kính',
  officer_manual_heavy: 'Chọn tay nhiều',
  abandon_suspect: 'Nghi nghỉ ngang',
  staff_request: 'Xin người bù',
  face_mismatch: 'Chấm mặt không khớp',
  face_uncertain: 'Chấm mặt cần hậu kiểm',
};
export const ALERT_STATUS = {
  open: ['Chưa nhận', 'p-bad'],
  acknowledged: ['Đang xử lý', 'p-warn'],
  resolved: ['Đã xử lý', 'p-ok'],
  dismissed: ['Đã bỏ qua', 'p-idle'],
} as const;

export function minutesSince(iso: string, now = Date.now()): number {
  return Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
}
export const fmtDuration = (m: number) =>
  m >= 60 ? `${Math.floor(m / 60)}g${String(m % 60).padStart(2, '0')}′` : `${m}′`;

/** Tên mục tiêu theo id, để hiện trong danh sách cảnh báo. */
export function useSiteNames() {
  const sites = useApi<{ items: { id: string; name: string }[] }>('/api/sites?pageSize=200');
  const map = new Map((sites.data?.items ?? []).map((s) => [s.id, s.name]));
  return (id: string | null, name?: string | null) => (id ? (name ?? map.get(id) ?? 'Mục tiêu') : '–');
}
