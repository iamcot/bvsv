/**
 * Vai trò dựng sẵn. Quyền ghi dạng `module.action`; "*" là mọi quyền.
 * Phạm vi dữ liệu (đơn vị/mục tiêu) do UserRole + UserSite quyết định, không nằm ở đây (docs/04 §4.1).
 */
export const DEFAULT_ROLES = [
  { code: 'admin', name: 'Quản trị hệ thống', permissions: ['*'] },
  {
    code: 'leadership',
    name: 'Ban lãnh đạo',
    permissions: ['dashboard.read', 'alerts.read', 'timesheet.read', 'requests.approve', 'reports.read'],
  },
  {
    code: 'hr_head',
    name: 'Trưởng phòng Hành chính',
    permissions: [
      'dashboard.read',
      'alerts.read',
      'alerts.resolve',
      'people.read',
      'people.write',
      'roster.write',
      'dispatch.write',
      'timesheet.read',
      'timesheet.close',
      'requests.approve',
      'rules.write',
      'reports.read',
    ],
  },
  {
    code: 'hr_branch',
    name: 'Hành chính chi nhánh',
    permissions: [
      'dashboard.read',
      'alerts.read',
      'alerts.resolve',
      'people.read',
      'people.write',
      'people.sensitive.read',
      'roster.write',
      'dispatch.write',
      'timesheet.read',
      'requests.write',
      'requests.approve',
      'reports.read',
    ],
  },
  {
    code: 'field_officer',
    name: 'Cán bộ nghiệp vụ',
    permissions: [
      'attendance.write',
      'attendance.remote',
      'alerts.read',
      'alerts.resolve',
      'people.read',
      'dispatch.write',
      'requests.write',
      'timesheet.read',
    ],
  },
  {
    code: 'site_commander',
    name: 'Chỉ huy mục tiêu',
    permissions: ['attendance.write', 'alerts.read', 'people.read', 'requests.write'],
  },
  { code: 'accountant', name: 'Kế toán', permissions: ['timesheet.read', 'timesheet.export'] },
] as const;

export type RoleCode = (typeof DEFAULT_ROLES)[number]['code'];
