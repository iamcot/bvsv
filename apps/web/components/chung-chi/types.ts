import type { CertificateStatus } from '@bvsv/shared';

export type CertType = {
  id: string;
  code: string;
  name: string;
  category: 'security' | 'fire' | 'first_aid' | 'other';
  validityMonths: number | null;
  isActive: boolean;
};
export type Cert = {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  orgUnitName: string;
  typeId: string;
  typeName: string;
  number: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  issuer: string | null;
  note: string | null;
  daysLeft: number | null;
  status: CertificateStatus;
};
export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
export type Course = {
  id: string;
  title: string;
  typeId: string | null;
  typeName: string | null;
  startsOn: string;
  endsOn: string | null;
  location: string | null;
  trainer: string | null;
  status: 'planned' | 'done' | 'cancelled';
  note: string | null;
  attendeeCount: number;
  passedCount: number;
};
export type Attendee = {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  orgUnitName: string;
  result: 'registered' | 'passed' | 'failed' | 'absent';
  score: number | null;
  certificateExpiresOn: string | null;
};
export type CourseDetail = Course & { attendees: Attendee[] };
export type Summary = {
  total: Record<CertificateStatus, number>;
  byType: { typeId: string; typeName: string; counts: Record<CertificateStatus, number> }[];
};

export const STATUS_COLOR: Record<CertificateStatus, string> = {
  no_expiry: 'default',
  valid: 'green',
  expiring_90: 'gold',
  expiring_60: 'orange',
  expiring_30: 'volcano',
  expired: 'red',
};
export const COURSE_STATUS: Record<Course['status'], [string, string]> = {
  planned: ['Kế hoạch', 'blue'],
  done: ['Đã tổ chức', 'green'],
  cancelled: ['Đã hủy', 'default'],
};
export const RESULT_LABEL: Record<Attendee['result'], [string, string]> = {
  registered: ['Đã đăng ký', 'default'],
  passed: ['Đạt', 'green'],
  failed: ['Không đạt', 'red'],
  absent: ['Vắng', 'orange'],
};
export const fmt = (d: string | null | undefined) => (d ? d.split('-').reverse().join('/') : '–');
