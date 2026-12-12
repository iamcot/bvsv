/** `query` phân biệt các mục cùng trỏ một trang (vd. `view=thieu-thua`): mục nào bấm thì mục đó sáng, trang mở đúng tab/bộ lọc. */
export type NavItem = { label: string; href: string; ready: boolean; badge?: number; query?: string };
/** Cấu trúc menu theo Đề án (mục II): 12 nhóm; mục chưa có màn hình đánh dấu ready: false (hiện "Sắp có"). */
export type NavGroup = { title: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    title: '01. Tổng quan điều hành',
    items: [
      { label: 'Dashboard Ban lãnh đạo', href: '/quan-tri/tong-quan', ready: true },
      { label: 'Tình hình quân số', href: '/quan-tri/quan-so', ready: true },
      { label: 'Tình hình ca trực', href: '/quan-tri/bang-truc-ca', ready: true },
      { label: 'Cảnh báo và công việc cần xử lý', href: '/quan-tri/canh-bao', ready: true },
    ],
  },
  {
    title: '02. Tổ chức & nhân sự',
    items: [
      { label: 'Cơ cấu tổ chức', href: '/quan-tri/to-chuc', ready: true },
      { label: 'Hồ sơ nhân sự', href: '/quan-tri/nhan-su', ready: true },
      { label: 'Hợp đồng lao động', href: '/quan-tri/hop-dong-lao-dong', ready: true },
      { label: 'Tiếp nhận nhân sự mới', href: '/quan-tri/tiep-nhan', ready: true },
      { label: 'Biến động nhân sự', href: '/quan-tri/bao-cao/bien-dong', ready: true },
      { label: 'Nhân sự nghỉ việc', href: '/quan-tri/nghi-viec', ready: true },
      { label: 'Nhân sự dự phòng', href: '/quan-tri/du-phong', ready: true },
    ],
  },
  {
    title: '03. Khách hàng & hợp đồng',
    items: [
      { label: 'Danh mục khách hàng', href: '/quan-tri/khach-hang', ready: true },
      { label: 'Danh mục mục tiêu bảo vệ', href: '/quan-tri/muc-tieu', ready: true },
      { label: 'Hợp đồng dịch vụ', href: '/quan-tri/hop-dong', ready: true },
      { label: 'Phụ lục hợp đồng', href: '/quan-tri/hop-dong', query: 'view=phu-luc', ready: true },
      { label: 'Đơn giá dịch vụ', href: '/quan-tri/hop-dong/loai-dich-vu', ready: true },
      { label: 'Yêu cầu đặc thù của khách hàng', href: '/quan-tri/yeu-cau-dac-thu', ready: false },
      {
        label: 'Theo dõi thời hạn hợp đồng',
        href: '/quan-tri/hop-dong',
        query: 'status=expiring',
        ready: true,
      },
      { label: 'Chi nhánh khách hàng', href: '/quan-tri/hop-dong/chi-nhanh-khach', ready: true },
      { label: 'Loại dịch vụ', href: '/quan-tri/hop-dong/loai-dich-vu', ready: true },
      { label: 'Nhập hợp đồng từ Excel', href: '/quan-tri/hop-dong/nhap-excel', ready: true },
    ],
  },
  {
    title: '04. Định biên & điều động',
    items: [
      { label: 'Danh mục vị trí bảo vệ', href: '/quan-tri/dinh-bien', query: 'view=vi-tri', ready: true },
      { label: 'Định biên theo hợp đồng', href: '/quan-tri/dinh-bien', ready: true },
      { label: 'Định biên nhân sự thực tế', href: '/quan-tri/quan-so', query: 'view=dinh-bien', ready: true },
      { label: 'Lệnh điều động nhân sự', href: '/quan-tri/dieu-dong', ready: true },
      { label: 'Điều động tăng cường', href: '/quan-tri/tang-cuong', ready: true },
      { label: 'Lịch sử điều động', href: '/quan-tri/dieu-dong', query: 'view=lich-su', ready: true },
      {
        label: 'Quản lý thiếu, thừa quân số',
        href: '/quan-tri/quan-so',
        query: 'view=thieu-thua',
        ready: true,
      },
    ],
  },
  {
    title: '05. Điều hành ca trực',
    items: [
      { label: 'Danh mục mẫu ca', href: '/quan-tri/mau-ca', ready: true },
      { label: 'Phân công ca trực', href: '/quan-tri/phan-ca', ready: true },
      { label: 'Lịch trực tuần, tháng', href: '/quan-tri/phan-ca', query: 'view=lich-thang', ready: true },
      { label: 'Bảng trực ca thời gian thực', href: '/quan-tri/bang-truc-ca', ready: true },
      { label: 'Bàn giao ca trực', href: '/quan-tri/ban-giao-ca', ready: true },
      { label: 'Quản lý ca thay thế', href: '/quan-tri/ca-thay-the', ready: false },
      { label: 'Quản lý mã QR', href: '/quan-tri/the-qr', ready: true },
    ],
  },
  {
    title: '06. Quản lý chấm công',
    items: [
      { label: 'Nhật ký chấm công', href: '/quan-tri/nhat-ky', ready: true },
      { label: 'Duyệt chấm mặt', href: '/quan-tri/duyet-cham-mat', ready: true },
      { label: 'Bảng công chi tiết', href: '/quan-tri/bang-cong', query: 'view=chi-tiet', ready: true },
      { label: 'Đăng ký nghỉ phép', href: '/quan-tri/don-giai-trinh', query: 'type=leave', ready: true },
      { label: 'Đăng ký đổi ca', href: '/quan-tri/don-giai-trinh', query: 'type=swap', ready: true },
      { label: 'Giải trình chấm công', href: '/quan-tri/don-giai-trinh', ready: true },
      { label: 'Điều chỉnh công', href: '/quan-tri/don-giai-trinh', query: 'status=approved', ready: true },
      { label: 'Tổng hợp công nhân viên', href: '/quan-tri/bang-cong', query: 'view=tong-hop', ready: true },
      { label: 'Quản lý kỳ công', href: '/quan-tri/ky-cong', ready: true },
    ],
  },
  {
    title: '07. Nghiệm thu & đối soát',
    items: [
      {
        label: 'Công theo hợp đồng',
        href: '/quan-tri/bao-cao/thong-ke/contract-vs-actual',
        query: 'view=hop-dong',
        ready: true,
      },
      {
        label: 'Công thực tế cung cấp',
        href: '/quan-tri/bao-cao/thong-ke/contract-vs-actual',
        query: 'view=thuc-te',
        ready: true,
      },
      {
        label: 'Đối soát công dịch vụ',
        href: '/quan-tri/bao-cao/thong-ke/contract-vs-actual',
        query: 'view=doi-soat',
        ready: true,
      },
      {
        label: 'Xác nhận công nghiệm thu',
        href: '/quan-tri/hop-dong/nghiem-thu',
        query: 'tab=xac-nhan',
        ready: true,
      },
      {
        label: 'Phê duyệt công nghiệm thu',
        href: '/quan-tri/hop-dong/nghiem-thu',
        query: 'tab=phe-duyet',
        ready: true,
      },
      {
        label: 'Khóa kỳ nghiệm thu',
        href: '/quan-tri/hop-dong/nghiem-thu',
        query: 'tab=khoa-ky',
        ready: true,
      },
      {
        label: 'Xuất biên bản nghiệm thu',
        href: '/quan-tri/hop-dong/nghiem-thu',
        query: 'tab=bien-ban',
        ready: true,
      },
    ],
  },
  {
    title: '08. Tiền lương & chi phí',
    items: [
      { label: 'Danh mục mức lương', href: '/quan-tri/muc-luong', ready: true },
      { label: 'Công tính lương', href: '/quan-tri/cong-tinh-luong', ready: true },
      { label: 'Lương và phụ cấp', href: '/quan-tri/luong-phu-cap', ready: true },
      { label: 'Bảng lương kế toán', href: '/quan-tri/bang-luong-ke-toan', ready: true },
      { label: 'Chi phí nhân công', href: '/quan-tri/chi-phi-nhan-cong', ready: true },
      { label: 'Doanh thu theo mục tiêu', href: '/quan-tri/doanh-thu', ready: true },
      { label: 'Phải thu theo tháng', href: '/quan-tri/hop-dong/phai-thu', ready: true },
      { label: 'Phân tích hiệu quả hợp đồng', href: '/quan-tri/hieu-qua-hop-dong', ready: true },
      { label: 'Xuất dữ liệu tính lương', href: '/quan-tri/xuat-luong', ready: true },
    ],
  },
  {
    title: '09. Kiểm soát chất lượng',
    items: [
      { label: 'Kiểm tra mục tiêu', href: '/quan-tri/kiem-tra-muc-tieu', ready: true },
      { label: 'Kiểm tra quân số, ca trực', href: '/quan-tri/quan-so', query: 'view=kiem-tra', ready: true },
      { label: 'Vi phạm nghiệp vụ', href: '/quan-tri/bao-cao/vi-pham', ready: true },
      { label: 'Phản ánh khách hàng', href: '/quan-tri/phan-anh', ready: true },
      { label: 'Sự cố an ninh', href: '/quan-tri/su-co', ready: true },
      { label: 'Theo dõi khắc phục', href: '/quan-tri/khac-phuc', ready: true },
      { label: 'Thi đua, khen thưởng', href: '/quan-tri/thi-dua', ready: true },
    ],
  },
  {
    title: '10. Đào tạo & hồ sơ',
    items: [
      { label: 'Tiêu chuẩn nhân viên bảo vệ', href: '/quan-tri/tieu-chuan', ready: false },
      { label: 'Hồ sơ và chứng chỉ', href: '/quan-tri/chung-chi', ready: true },
      { label: 'Kế hoạch đào tạo', href: '/quan-tri/ke-hoach-dao-tao', ready: true },
      { label: 'Kết quả đào tạo', href: '/quan-tri/ket-qua-dao-tao', ready: true },
      { label: 'Huấn luyện PCCC và CNCH', href: '/quan-tri/pccc', ready: false },
      { label: 'Theo dõi thời hạn chứng chỉ', href: '/quan-tri/han-chung-chi', ready: true },
    ],
  },
  {
    title: '11. Báo cáo & thống kê',
    items: [
      { label: 'Báo cáo tổng hợp', href: '/quan-tri/bao-cao', ready: true },
      { label: 'Báo cáo quân số', href: '/quan-tri/bao-cao/quan-so', ready: true },
      { label: 'Báo cáo biến động nhân sự', href: '/quan-tri/bao-cao/bien-dong', ready: true },
      {
        label: 'Báo cáo thống kê (tuyển dụng, giờ làm thêm…)',
        href: '/quan-tri/bao-cao/thong-ke',
        ready: true,
      },
      { label: 'Báo cáo chấm công', href: '/quan-tri/bao-cao/thong-ke/attendance', ready: true },
      { label: 'Báo cáo nghiệm thu', href: '/quan-tri/bao-cao/thong-ke/acceptance', ready: true },
      { label: 'Báo cáo chất lượng dịch vụ', href: '/quan-tri/bao-cao/thong-ke/quality', ready: true },
      { label: 'Báo cáo doanh thu, chi phí', href: '/quan-tri/bao-cao/thong-ke/revenue-cost', ready: true },
      { label: 'KPI chi nhánh', href: '/quan-tri/kpi', ready: true },
      { label: 'Báo cáo hiệu quả chi nhánh', href: '/quan-tri/kpi', ready: true },
      { label: 'Báo cáo hợp đồng', href: '/quan-tri/hop-dong/bao-cao', ready: true },
    ],
  },
  {
    title: '12. Quản trị hệ thống',
    items: [
      { label: 'Quản lý tài khoản', href: '/quan-tri/tai-khoan', ready: true },
      { label: 'Vai trò và phân quyền', href: '/quan-tri/vai-tro', ready: true },
      { label: 'Phạm vi quản lý dữ liệu', href: '/quan-tri/pham-vi', ready: true },
      { label: 'Quản lý ủy quyền', href: '/quan-tri/uy-quyen', ready: true },
      { label: 'Cấu hình quy tắc nghiệp vụ', href: '/quan-tri/cau-hinh', query: 'tab=quy-tac', ready: true },
      {
        label: 'Cấu hình quy trình phê duyệt',
        href: '/quan-tri/cau-hinh',
        query: 'tab=quy-trinh',
        ready: true,
      },
      { label: 'Nhập, xuất dữ liệu Excel', href: '/quan-tri/nhap-excel', ready: true },
      { label: 'Nhật ký hệ thống', href: '/quan-tri/nhat-ky-he-thong', ready: true },
      { label: 'Sao lưu dữ liệu', href: '/quan-tri/sao-luu', ready: true },
      { label: 'Mục tiêu thử', href: '/quan-tri/muc-tieu-thu', ready: true },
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
