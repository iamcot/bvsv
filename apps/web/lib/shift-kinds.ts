/** Loại hình ca theo Đề án (mục IV.5). `kind` do API lưu trên mẫu ca. */
export const SHIFT_KINDS: Record<string, string> = {
  h24: 'Vị trí 24/24/7',
  day12: 'Ca ngày 12 giờ',
  night12: 'Ca đêm 12 giờ',
  shift8: 'Ca 8 giờ',
  office: 'Ca hành chính',
  reinforce: 'Ca tăng cường',
  escort: 'Ca áp tải',
  special: 'Ca đặc thù',
};
export const shiftKindLabel = (k: string | null | undefined) => (k ? (SHIFT_KINDS[k] ?? k) : '–');
