/** Ký hiệu bảng công theo Đề án (mục V.4). Chỉ để hiển thị; dữ liệu gốc lưu giờ, loại giờ và trạng thái duyệt. */
export const WORK_SYMBOLS: { code: string; label: string }[] = [
  { code: 'X', label: 'Có làm việc' },
  { code: 'N', label: 'Nghỉ theo lịch' },
  { code: 'P', label: 'Nghỉ phép' },
  { code: 'KL', label: 'Nghỉ không lương' },
  { code: 'O', label: 'Nghỉ ốm' },
  { code: 'L', label: 'Nghỉ lễ' },
  { code: 'DT', label: 'Đào tạo' },
  { code: 'TC', label: 'Trực tăng cường' },
  { code: 'MC', label: 'Thiếu dữ liệu chấm công' },
  { code: 'VC', label: 'Vắng ca' },
  { code: 'GT', label: 'Chờ giải trình' },
  { code: 'BS', label: 'Công bổ sung đã duyệt' },
];
/** Ưu tiên khi một ô có nhiều ca: ký hiệu cần xử lý hiện trước. */
export const SYMBOL_ORDER = ['VC', 'MC', 'GT', 'BS', 'TC', 'KL', 'O', 'DT', 'P', 'L', 'N', 'X'];
export const pickSymbol = (symbols: (string | undefined)[]): string | undefined =>
  SYMBOL_ORDER.find((s) => symbols.includes(s));
