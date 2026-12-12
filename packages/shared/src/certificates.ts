import { EXPIRY_MILESTONES, daysBetween } from './contracts.js';

/** Tình trạng hạn của một chứng chỉ (D5), tính theo ngày công hôm nay. */
export type CertificateStatus =
  'no_expiry' | 'valid' | 'expiring_90' | 'expiring_60' | 'expiring_30' | 'expired';

export const CERTIFICATE_STATUS_LABEL: Record<CertificateStatus, string> = {
  no_expiry: 'Không thời hạn',
  valid: 'Còn hạn',
  expiring_90: 'Còn dưới 90 ngày',
  expiring_60: 'Còn dưới 60 ngày',
  expiring_30: 'Còn dưới 30 ngày',
  expired: 'Đã hết hạn',
};

export const CERTIFICATE_CATEGORY_LABEL: Record<string, string> = {
  security: 'Nghiệp vụ bảo vệ',
  fire: 'PCCC và CNCH',
  first_aid: 'Sơ cấp cứu',
  other: 'Khác',
};

export function certificateStatus(expiresOn: string | null, today: string): CertificateStatus {
  if (!expiresOn) return 'no_expiry';
  const left = daysBetween(today, expiresOn);
  if (left < 0) return 'expired';
  const [m90, m60, m30] = EXPIRY_MILESTONES;
  if (left <= m30) return 'expiring_30';
  if (left <= m60) return 'expiring_60';
  if (left <= m90) return 'expiring_90';
  return 'valid';
}

/** Cộng tháng vào ngày YYYY-MM-DD; ngày cuối tháng được kẹp (31/01 + 1 tháng = 28/02). */
export function addMonths(ymd: string, months: number): string {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${String(nm + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
