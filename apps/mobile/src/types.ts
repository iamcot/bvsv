export type Region = 'Miền Bắc' | 'Miền Trung' | 'Miền Nam';

/** Cấp chỉ huy, từ thấp đến cao. */
export const COMMAND_LEVELS = [
  'Bảo vệ',
  'Tổ trưởng',
  'Đội trưởng',
  'Chỉ huy mục tiêu',
  'Cán bộ nghiệp vụ',
] as const;
export type CommandLevel = (typeof COMMAND_LEVELS)[number];

export type Guard = {
  id: string;
  code: string;
  name: string;
  phone: string;
  level: CommandLevel;
  region: Region;
  branch: string;
  /** Mục tiêu đang được biên chế (null = chưa gán). */
  homeSiteId: string | null;
  /** Cán bộ quản lý trực tiếp (tên). */
  manager: string;
};

export type Post = { id: string; name: string; required: number };

export type Site = {
  id: string;
  code: string;
  name: string;
  address: string;
  region: Region;
  branch: string;
  /** Giờ bắt đầu/kết thúc ca, tính bằng phút trong ngày (ca qua đêm: end < start). */
  shiftStartMin: number;
  shiftEndMin: number;
  /** Chốt lẻ: 1 bảo vệ, cho phép chấm hộ từ xa. */
  isolated: boolean;
  posts: Post[];
};

export type RosterEntry = {
  guardId: string;
  siteId: string;
  postId: string;
  dispatchId?: string;
  /** Id dòng lịch ca ở server (chỉ khi dùng dữ liệu thật). */
  rosterEntryId?: string;
};

export type CheckMethod = 'face' | 'qr' | 'manual' | 'remote' | 'unknown';
export type CheckKind = 'in' | 'out';

export type AttendanceEvent = {
  id: string;
  guardId: string;
  siteId: string;
  postId: string | null;
  kind: CheckKind;
  method: CheckMethod;
  /** Giờ (mô phỏng giờ máy chủ), ms epoch. */
  at: number;
  reason?: string;
  note?: string;
  /** URI ảnh kèm (file cục bộ, chờ tải lên storage); 'simulated' = ảnh giả lập. */
  photo?: string;
  /** Chấm khi mất mạng, chờ đồng bộ. */
  pending?: boolean;
  flagged?: boolean;
};

export type DispatchStatus = 'draft' | 'confirmed' | 'rejected';
export type DispatchRelation = 'same-manager' | 'other-manager' | 'other-branch' | 'outside-list';

export type Dispatch = {
  id: string;
  guardId: string | null;
  /** Dùng khi người ngoài hệ thống/danh sách: nhập tay. */
  guardName: string;
  toSiteId: string;
  postId: string | null;
  fromLabel: string;
  relation: DispatchRelation;
  reason: string;
  createdAt: number;
  status: DispatchStatus;
  /** Server cho phép người dùng này xác nhận lệnh nháp (chỉ khi dùng dữ liệu thật). */
  canConfirm?: boolean;
};

export type AlertSeverity = 'bad' | 'warn';
export type AlertStatus = 'open' | 'acknowledged' | 'resolved';
export type Alert = {
  id: string;
  kind: 'post_gap' | 'missing_checkout' | 'out_of_geofence' | 'double_checkin';
  siteId: string;
  postId?: string;
  severity: AlertSeverity;
  title: string;
  detail: string;
  at: number;
  status: AlertStatus;
  resolution?: string;
  /** Cấp leo thang hiện tại (1 = cán bộ, 2 = hành chính, 3 = lãnh đạo). */
  level?: number;
  gapMinutes?: number;
};

export type Officer = {
  id: string;
  name: string;
  title: string;
  branch: string;
  region: Region;
  phone: string;
  siteIds: string[];
};

export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
/** Đơn giải trình công (sửa công chỉ qua đơn được duyệt). */
export type CorrectionRequest = {
  id: string;
  code: string;
  guardId: string;
  guardName: string;
  workDate: string;
  type: string;
  reason: string;
  status: RequestStatus;
  /** Vai trò của bước duyệt đang chờ. */
  awaitingRole: string | null;
  createdAt: number;
  proposed: { inAt?: string; outAt?: string };
};
