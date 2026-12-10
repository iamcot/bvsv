export type NavItem = { label: string; href: string; ready: boolean; badge?: number };
export type NavGroup = { title: string; items: NavItem[] };

const soon = (slug: string) => `/sap-co/${slug}`;

export const NAV: NavGroup[] = [
  {
    title: 'Vận hành',
    items: [
      { label: 'Tổng quan', href: '/tong-quan', ready: true },
      { label: 'Bảng trực ca', href: soon('bang-truc-ca'), ready: false },
      { label: 'Cảnh báo', href: soon('canh-bao'), ready: false, badge: 3 },
      { label: 'Điều động', href: soon('dieu-dong'), ready: false },
    ],
  },
  {
    title: 'Chấm công',
    items: [
      { label: 'Bảng công', href: soon('bang-cong'), ready: false },
      { label: 'Đơn giải trình', href: soon('don-giai-trinh'), ready: false, badge: 5 },
      { label: 'Kỳ công', href: soon('ky-cong'), ready: false },
      { label: 'Nhật ký', href: soon('nhat-ky'), ready: false },
    ],
  },
  {
    title: 'Danh mục',
    items: [
      { label: 'Cây tổ chức', href: '/to-chuc', ready: true },
      { label: 'Nhân sự', href: '/nhan-su', ready: true },
      { label: 'Khách hàng & mục tiêu', href: '/khach-hang', ready: true },
      { label: 'Mẫu ca', href: soon('mau-ca'), ready: false },
      { label: 'Phân ca', href: soon('phan-ca'), ready: false },
    ],
  },
  {
    title: 'Báo cáo',
    items: [{ label: 'Báo cáo', href: soon('bao-cao'), ready: false }],
  },
  {
    title: 'Hệ thống',
    items: [
      { label: 'Tài khoản & quyền', href: soon('tai-khoan'), ready: false },
      { label: 'Cấu hình quy tắc', href: soon('cau-hinh'), ready: false },
    ],
  },
];

/** 4 mục chính trên thanh dưới khi xem bằng điện thoại. */
export const MOBILE_TABS: { label: string; href: string }[] = [
  { label: 'Tổng quan', href: '/tong-quan' },
  { label: 'Nhân sự', href: '/nhan-su' },
  { label: 'Mục tiêu', href: '/khach-hang' },
  { label: 'Tổ chức', href: '/to-chuc' },
];

export const SOON_TITLES: Record<string, string> = Object.fromEntries(
  NAV.flatMap((g) => g.items)
    .filter((i) => !i.ready)
    .map((i) => [i.href.replace('/sap-co/', ''), i.label]),
);
