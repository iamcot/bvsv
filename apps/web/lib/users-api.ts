/**
 * Hợp đồng API quản lý tài khoản mà web đang giả định. Mọi chỗ gọi API tài khoản nằm ở file này
 * để khi luồng API chốt hình dạng thật chỉ phải sửa một nơi.
 */
export type UserRole = { roleCode: string; orgUnitId: string };
export type UserSite = { siteId: string; fromDate: string; toDate: string | null };
export type UserRow = {
  id: string;
  username: string;
  fullName: string;
  phone: string | null;
  employeeId: string | null;
  status: 'active' | 'locked';
  roles: UserRole[];
  sites: UserSite[];
  lastLoginAt: string | null;
};
export type RoleDef = { code: string; name: string; assignable?: boolean; siteScoped?: boolean };

export const ROLE_FALLBACK: RoleDef[] = [
  { code: 'admin', name: 'Quản trị hệ thống' },
  { code: 'leadership', name: 'Ban lãnh đạo' },
  { code: 'hr_head', name: 'Trưởng phòng hành chính' },
  { code: 'hr_branch', name: 'Hành chính chi nhánh' },
  { code: 'accountant', name: 'Kế toán' },
  { code: 'field_officer', name: 'Cán bộ nghiệp vụ', siteScoped: true },
  { code: 'site_commander', name: 'Chỉ huy mục tiêu', siteScoped: true },
];

/** Vai trò/mục tiêu được sửa bằng PATCH: gửi danh sách mới (máy chủ chỉ thay phần trong phạm vi người sửa). */
export const usersPath = {
  list: (q: string, status: string, page: number) =>
    `/api/users?pageSize=50&page=${page}${q ? `&q=${encodeURIComponent(q)}` : ''}${status === 'norole' ? '&noRole=true' : status ? `&status=${status}` : ''}`,
  roles: '/api/roles',
  create: '/api/users',
  update: (id: string) => `/api/users/${id}`,
  remove: (id: string) => `/api/users/${id}`,
  lock: (id: string) => `/api/users/${id}/lock`,
  unlock: (id: string) => `/api/users/${id}/unlock`,
  resetPassword: (id: string) => `/api/users/${id}/reset-password`,
};
