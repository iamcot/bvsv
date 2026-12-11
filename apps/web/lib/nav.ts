export type NavItem = { label: string; href: string; ready: boolean; badge?: number };
export type NavGroup = { title: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    title: 'Vận hành',
    items: [
      { label: 'Tổng quan', href: '/quan-tri/tong-quan', ready: true },
      { label: 'Bảng trực ca', href: '/quan-tri/bang-truc-ca', ready: true },
      { label: 'Cảnh báo', href: '/quan-tri/canh-bao', ready: true },
      { label: 'Điều động', href: '/quan-tri/dieu-dong', ready: true },
    ],
  },
  {
    title: 'Chấm công',
    items: [
      { label: 'Bảng công', href: '/quan-tri/bang-cong', ready: true },
      { label: 'Đơn giải trình, nghỉ, đổi ca', href: '/quan-tri/don-giai-trinh', ready: true },
      { label: 'Kỳ công', href: '/quan-tri/ky-cong', ready: true },
      { label: 'Nhật ký chấm công', href: '/quan-tri/nhat-ky', ready: true },
    ],
  },
  {
    title: 'Danh mục',
    items: [
      { label: 'Cây tổ chức', href: '/quan-tri/to-chuc', ready: true },
      { label: 'Nhân sự', href: '/quan-tri/nhan-su', ready: true },
      { label: 'Khách hàng & mục tiêu', href: '/quan-tri/khach-hang', ready: true },
      { label: 'Mẫu ca', href: '/quan-tri/mau-ca', ready: true },
      { label: 'Định biên', href: '/quan-tri/dinh-bien', ready: true },
      { label: 'Phân ca', href: '/quan-tri/phan-ca', ready: true },
      { label: 'Thẻ QR', href: '/quan-tri/the-qr', ready: true },
    ],
  },
  {
    title: 'Báo cáo',
    items: [{ label: 'Báo cáo tổng quan', href: '/quan-tri/bao-cao', ready: true }],
  },
  {
    title: 'Hệ thống',
    items: [
      { label: 'Tài khoản & quyền', href: '/quan-tri/tai-khoan', ready: true },
      { label: 'Vai trò & quyền', href: '/quan-tri/vai-tro', ready: true },
      { label: 'Ủy quyền', href: '/quan-tri/uy-quyen', ready: true },
      { label: 'Cấu hình quy tắc', href: '/quan-tri/cau-hinh', ready: true },
      { label: 'Nhật ký hệ thống', href: '/quan-tri/nhat-ky-he-thong', ready: true },
      { label: 'Nhập Excel', href: '/quan-tri/nhap-excel', ready: true },
    ],
  },
];

/** Các mục chính trên thanh dưới khi xem bằng điện thoại (mục thứ 5 là "Thêm"). */
export const MOBILE_TABS: { label: string; href: string }[] = [
  { label: 'Trực ca', href: '/quan-tri/bang-truc-ca' },
  { label: 'Cảnh báo', href: '/quan-tri/canh-bao' },
  { label: 'Duyệt đơn', href: '/quan-tri/don-giai-trinh' },
  { label: 'Nhân sự', href: '/quan-tri/nhan-su' },
];
