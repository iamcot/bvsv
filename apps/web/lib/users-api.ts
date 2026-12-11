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
  status: 'active' | 'locked';
  roles: UserRole[];
  sites: UserSite[];
  lastLoginAt: string | null;
};
export type RoleDef = { code: string; name: string };

export const ROLE_FALLBACK: RoleDef[] = [
  { code: 'admin', name: 'Quản trị hệ thống' },
  { code: 'leadership', name: 'Ban lãnh đạo' },
  { code: 'hr_head', name: 'Trưởng phòng hành chính' },
  { code: 'hr_branch', name: 'Hành chính chi nhánh' },
  { code: 'accountant', name: 'Kế toán' },
  { code: 'field_officer', name: 'Cán bộ nghiệp vụ' },
  { code: 'site_commander', name: 'Chỉ huy mục tiêu' },
];
/** Vai trò cấp mục tiêu: cần giao mục tiêu cụ thể (user_sites) mới thấy dữ liệu. */
export const SITE_LEVEL_ROLES = new Set(['field_officer', 'site_commander']);

export const usersPath = {
  list: (q: string, status: string, page: number) =>
    `/api/users?pageSize=50&page=${page}${q ? `&q=${encodeURIComponent(q)}` : ''}${status ? `&status=${status}` : ''}`,
  roles: '/api/roles',
  create: '/api/users',
  update: (id: string) => `/api/users/${id}`,
  lock: (id: string) => `/api/users/${id}/lock`,
  unlock: (id: string) => `/api/users/${id}/unlock`,
  resetPassword: (id: string) => `/api/users/${id}/reset-password`,
  roleAdd: (id: string) => `/api/users/${id}/roles`,
  roleRemove: (id: string, roleCode: string, orgUnitId: string) =>
    `/api/users/${id}/roles/${roleCode}/${orgUnitId}`,
  siteAdd: (id: string) => `/api/users/${id}/sites`,
  siteRemove: (id: string, siteId: string) => `/api/users/${id}/sites/${siteId}`,
};
