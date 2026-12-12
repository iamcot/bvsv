export type NavItem = { label: string; href: string; ready: boolean; badge?: number };
export type NavGroup = { title: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    title: '01. Tổng quan',
    items: [
      { label: 'Tổng quan điều hành', href: '/quan-tri/tong-quan', ready: true },
      { label: 'Cảnh báo nghiệp vụ', href: '/quan-tri/canh-bao', ready: true },
    ],
  },
  {
    title: '02. Quản lý danh mục',
    items: [
      { label: 'Cơ cấu tổ chức', href: '/quan-tri/to-chuc', ready: true },
      { label: 'Danh mục nhân sự', href: '/quan-tri/nhan-su', ready: true },
      { label: 'Khách hàng', href: '/quan-tri/khach-hang', ready: true },
      { label: 'Mục tiêu bảo vệ', href: '/quan-tri/muc-tieu', ready: true },
      { label: 'Danh mục ca trực', href: '/quan-tri/mau-ca', ready: true },
    ],
  },
  {
    title: '02b. Hợp đồng',
    items: [
      { label: 'Hợp đồng', href: '/quan-tri/hop-dong', ready: true },
      { label: 'Chi nhánh khách hàng', href: '/quan-tri/hop-dong/chi-nhanh-khach', ready: true },
      { label: 'Loại dịch vụ', href: '/quan-tri/hop-dong/loai-dich-vu', ready: true },
      { label: 'Nhập hợp đồng Excel', href: '/quan-tri/hop-dong/nhap-excel', ready: true },
      { label: 'Báo cáo hợp đồng', href: '/quan-tri/hop-dong/bao-cao', ready: true },
      { label: 'Nghiệm thu theo giờ', href: '/quan-tri/hop-dong/nghiem-thu', ready: true },
    ],
  },
  {
    title: '03. Điều hành nghiệp vụ',
    items: [
      { label: 'Định biên nhân sự', href: '/quan-tri/dinh-bien', ready: true },
      { label: 'Quản lý quân số', href: '/quan-tri/quan-so', ready: true },
      { label: 'Điều động nhân sự', href: '/quan-tri/dieu-dong', ready: true },
      { label: 'Nhân sự tăng cường', href: '/quan-tri/tang-cuong', ready: true },
      { label: 'Phân công ca trực', href: '/quan-tri/phan-ca', ready: true },
      { label: 'Bảng trực ca', href: '/quan-tri/bang-truc-ca', ready: true },
      { label: 'Quản lý mã QR', href: '/quan-tri/the-qr', ready: true },
    ],
  },
  {
    title: '04. Quản lý chấm công',
    items: [
      { label: 'Nhật ký chấm công', href: '/quan-tri/nhat-ky', ready: true },
      { label: 'Đơn nghỉ, đổi ca, giải trình', href: '/quan-tri/don-giai-trinh', ready: true },
      { label: 'Bảng tổng hợp công', href: '/quan-tri/bang-cong', ready: true },
      { label: 'Quản lý kỳ công', href: '/quan-tri/ky-cong', ready: true },
    ],
  },
  {
    title: '05. Nghiệm thu và đối soát',
    items: [
      { label: 'Đối soát công thực tế', href: '/quan-tri/doi-soat', ready: false },
      { label: 'Xác nhận công nghiệm thu', href: '/quan-tri/nghiem-thu', ready: false },
    ],
  },
  {
    title: '06. Báo cáo và thống kê',
    items: [
      { label: 'Báo cáo tổng hợp', href: '/quan-tri/bao-cao', ready: true },
      { label: 'Báo cáo quân số', href: '/quan-tri/bao-cao/quan-so', ready: true },
      { label: 'Báo cáo chấm công', href: '/quan-tri/bao-cao/cham-cong', ready: false },
      { label: 'Báo cáo biến động nhân sự', href: '/quan-tri/bao-cao/bien-dong', ready: true },
      { label: 'Báo cáo vi phạm nghiệp vụ', href: '/quan-tri/bao-cao/vi-pham', ready: true },
      { label: 'Báo cáo khách hàng', href: '/quan-tri/bao-cao/khach-hang', ready: false },
    ],
  },
  {
    title: '07. Quản trị hệ thống',
    items: [
      { label: 'Quản lý tài khoản', href: '/quan-tri/tai-khoan', ready: true },
      { label: 'Vai trò và phân quyền', href: '/quan-tri/vai-tro', ready: true },
      { label: 'Quản lý ủy quyền', href: '/quan-tri/uy-quyen', ready: true },
      { label: 'Cấu hình quy tắc', href: '/quan-tri/cau-hinh', ready: true },
      { label: 'Nhập dữ liệu Excel', href: '/quan-tri/nhap-excel', ready: true },
      { label: 'Nhật ký hệ thống', href: '/quan-tri/nhat-ky-he-thong', ready: true },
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
