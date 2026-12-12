/** Phản ánh khách hàng, sự cố an ninh, thi đua khen thưởng (D4). */
export type Complaint = {
  id: string;
  siteId: string;
  siteName: string;
  receivedOn: string;
  reporter: string | null;
  content: string;
  severity: 'minor' | 'major' | 'critical';
  status: 'open' | 'handling' | 'closed';
  handlingNote: string | null;
  resolution: string | null;
  stale: boolean;
};
export type Incident = {
  id: string;
  siteId: string;
  siteName: string;
  occurredAt: string;
  category: string;
  severity: 'minor' | 'major' | 'critical';
  description: string;
  action: string | null;
  status: 'open' | 'handling' | 'closed';
  resolution: string | null;
};
export type Commendation = {
  id: string;
  siteName: string;
  employeeName: string | null;
  awardedOn: string;
  title: string;
  reason: string | null;
  amount: number | null;
};
export const CASE_STATUS_TAG = {
  open: { label: 'Chưa tiếp nhận', color: 'red' },
  handling: { label: 'Đang xử lý', color: 'orange' },
  closed: { label: 'Đã đóng', color: 'green' },
} as const;
export const INCIDENT_CATEGORY: Record<string, string> = {
  theft: 'Mất cắp',
  fire: 'Cháy nổ',
  intrusion: 'Xâm nhập',
  fight: 'Đánh nhau, gây rối',
  accident: 'Tai nạn',
  property_damage: 'Hư hỏng tài sản',
  other: 'Khác',
};
