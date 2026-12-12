/** Mã số thuế doanh nghiệp: 10 số, hoặc 10 số + "-" + 3 số cho đơn vị phụ thuộc. */
export const TAX_CODE_RE = /^\d{10}(-\d{3})?$/;

export const isTaxCode = (s: string): boolean => TAX_CODE_RE.test(s.trim());

/** Viết tắt thường gặp trong tên doanh nghiệp: giữ nguyên chữ hoa khi chuyển sang Capital Case. */
const KEEP_UPPER = new Set([
  'TNHH',
  'MTV',
  'TMCP',
  'CP',
  'JSC',
  'LTD',
  'CO',
  'VN',
  'ATM',
  'PGD',
  'KCN',
  'TP',
  'XNK',
  'SX',
  'TM',
  'DV',
  'BVSV',
  'HCM',
  'II',
  'III',
  'IV',
]);
const KEEP_UPPER_SINGLE = KEEP_UPPER;

/**
 * Tên viết hoa toàn bộ (như dữ liệu tra từ cơ quan thuế) → Capital Case: "NGÂN HÀNG TNHH INDOVINA" → "Ngân Hàng TNHH Indovina".
 * Tên đã có chữ thường được giữ nguyên (người dùng đã tự chỉnh).
 */
export function toCapitalCase(name: string): string {
  const s = name.trim().replace(/\s+/g, ' ');
  if (!s || s !== s.toLocaleUpperCase('vi-VN')) return s;
  return s
    .split(' ')
    .map((w) => {
      // Tách phần chữ khỏi dấu câu đầu/cuối: "(VIETINBANK)" → "(Vietinbank)"
      const m = /^([^\p{L}\p{N}]*)([\p{L}\p{N}&./-]+)([^\p{L}\p{N}]*)$/u.exec(w);
      if (!m) return w;
      const [, pre, core, post] = m as unknown as [string, string, string, string];
      if (KEEP_UPPER_SINGLE.has(core)) return w;
      const lower = core.toLocaleLowerCase('vi-VN');
      return `${pre}${lower.charAt(0).toLocaleUpperCase('vi-VN')}${lower.slice(1)}${post}`;
    })
    .join(' ');
}
