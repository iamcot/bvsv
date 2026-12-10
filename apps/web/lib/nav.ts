export type NavItem = { label: string; href: string; ready: boolean; badge?: number };
export type NavGroup = { title: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    title: 'Vận hành',
    items: [
      { label: 'Tổng quan', href: '/tong-quan', ready: true },
      { label: 'Bảng trực ca', href: '/bang-truc-ca', ready: true },
      { label: 'Cảnh báo', href: '/canh-bao', ready: true, badge: 3 },
      { label: 'Điều động', href: '/dieu-dong', ready: true },
    ],
  },
  {
    title: 'Chấm công',
    items: [
      { label: 'Bảng công', href: '/bang-cong', ready: true },
      { label: 'Đơn giải trình', href: '/don-giai-trinh', ready: true, badge: 5 },
      { label: 'Kỳ công', href: '/ky-cong', ready: true },
      { label: 'Nhật ký chấm công', href: '/nhat-ky', ready: true },
    ],
  },
  {
    title: 'Danh mục',
    items: [
      { label: 'Cây tổ chức', href: '/to-chuc', ready: true },
      { label: 'Nhân sự', href: '/nhan-su', ready: true },
      { label: 'Khách hàng & mục tiêu', href: '/khach-hang', ready: true },
      { label: 'Mẫu ca', href: '/mau-ca', ready: true },
      { label: 'Phân ca', href: '/phan-ca', ready: true },
    ],
  },
  {
    title: 'Báo cáo',
    items: [{ label: 'Báo cáo', href: '/bao-cao', ready: true }],
  },
  {
    title: 'Hệ thống',
    items: [
      { label: 'Tài khoản & quyền', href: '/tai-khoan', ready: true },
      { label: 'Cấu hình quy tắc', href: '/cau-hinh', ready: true },
      { label: 'Nhập Excel', href: '/nhap-excel', ready: true },
    ],
  },
];

/** Các mục chính trên thanh dưới khi xem bằng điện thoại (mục thứ 5 là "Thêm"). */
export const MOBILE_TABS: { label: string; href: string }[] = [
  { label: 'Trực ca', href: '/bang-truc-ca' },
  { label: 'Cảnh báo', href: '/canh-bao' },
  { label: 'Duyệt đơn', href: '/don-giai-trinh' },
  { label: 'Nhân sự', href: '/nhan-su' },
];
