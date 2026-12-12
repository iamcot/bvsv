/** Kiểm tra mục tiêu (D4). */
export type InspectionRow = {
  id: string;
  siteId: string;
  siteName: string;
  siteCode: string;
  inspectDate: string;
  kind: 'scheduled' | 'surprise';
  inspectorName: string | null;
  score: number;
  grade: 'good' | 'fair' | 'pass' | 'poor';
  violationCount: number;
  openViolations: number;
};
export type Violation = {
  id: string;
  inspectionId: string;
  siteId: string;
  siteName: string | null;
  description: string;
  severity: 'minor' | 'major' | 'critical';
  photoKey: string | null;
  dueDate: string | null;
  overdue: boolean;
  status: 'open' | 'fixed' | 'verified';
  fixNote: string | null;
  fixedByName: string | null;
  verifiedByName: string | null;
};
export type InspectionDetail = InspectionRow & {
  note: string | null;
  items: {
    criterionKey: string;
    label: string;
    weight: number;
    passed: boolean | null;
    note: string | null;
    photoKey: string | null;
  }[];
  violations: Violation[];
};
export const GRADE_TAG = {
  good: { label: 'Tốt', color: 'green' },
  fair: { label: 'Khá', color: 'blue' },
  pass: { label: 'Đạt', color: 'orange' },
  poor: { label: 'Yếu', color: 'red' },
} as const;
export const SEVERITY_TAG = {
  minor: { label: 'Nhẹ', color: 'default' },
  major: { label: 'Nghiêm trọng', color: 'orange' },
  critical: { label: 'Rất nghiêm trọng', color: 'red' },
} as const;
export const VIOLATION_STATUS_TAG = {
  open: { label: 'Chưa khắc phục', color: 'red' },
  fixed: { label: 'Chờ xác nhận', color: 'orange' },
  verified: { label: 'Đã xác nhận', color: 'green' },
} as const;
export const KIND_LABEL = { scheduled: 'Định kỳ', surprise: 'Đột xuất' } as const;
