/** Bỏ dấu tiếng Việt, hạ chữ thường, gộp khoảng trắng: dùng để nhận diện tiêu đề cột và tạo mã. */
export function fold(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function slug(s: unknown, max = 24): string {
  return fold(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

export function text(v: unknown): string {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object' && v !== null && 'richText' in v) {
    return (v as { richText: { text: string }[] }).richText
      .map((r) => r.text)
      .join('')
      .trim();
  }
  if (typeof v === 'object' && v !== null && 'result' in v) return text((v as { result: unknown }).result);
  return String(v).trim();
}

export interface Parsed<T> {
  value?: T;
  /** Cảnh báo: dữ liệu vẫn dùng được nhưng đã được chỉnh. */
  warning?: string;
  /** Lỗi: bỏ dòng hoặc bỏ trường. */
  error?: string;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

function isoDate(y: number, m: number, d: number): string | undefined {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return undefined;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Ngày dạng dd/mm/yyyy, Date của Excel, số serial Excel; "mm/yyyy" lấy ngày 1 kèm cảnh báo. Trả về YYYY-MM-DD. */
export function parseDateVN(v: unknown): Parsed<string> {
  if (v instanceof Date) return { value: v.toISOString().slice(0, 10) };
  const s = text(v);
  if (!s) return {};
  if (/^\d{5}$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000);
    return { value: d.toISOString().slice(0, 10), warning: 'ngày dạng số Excel' };
  }
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) {
    const iso = isoDate(Number(m[3]), Number(m[2]), Number(m[1]));
    return iso ? { value: iso } : { error: 'ngày không hợp lệ' };
  }
  m = /^(\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) {
    const iso = isoDate(Number(m[2]), Number(m[1]), 1);
    return iso ? { value: iso, warning: 'chỉ có tháng/năm, lấy ngày 1' } : { error: 'ngày không hợp lệ' };
  }
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{3})$/.exec(s);
  if (m) return { error: 'năm thiếu chữ số' };
  return { error: 'không đọc được ngày' };
}

/** CCCD 12 số. CMND 9 số được báo lỗi để người nhập bổ sung (mã nhân viên theo CCCD). */
export function parseCccd(v: unknown): Parsed<string> {
  const d = text(v).replace(/\D/g, '');
  if (!d) return { error: 'thiếu CCCD' };
  if (d.length === 12) return { value: d };
  if (d.length === 9) return { error: 'CMND 9 số, cần CCCD 12 số' };
  return { error: `CCCD có ${d.length} chữ số, cần 12` };
}

/** Số điện thoại Việt Nam: giữ số đầu tiên nếu có nhiều số, thêm số 0 đầu nếu mất. */
export function parsePhone(v: unknown): Parsed<string> {
  const raw = text(v);
  if (!raw) return {};
  const parts = raw
    .split(/[\s,;/\n-]+/)
    .map((p) => p.replace(/\D/g, ''))
    .filter(Boolean);
  const joined = raw.replace(/\D/g, '');
  let first = parts[0] ?? joined;
  let warning: string | undefined;
  if (joined.length >= 18 && parts.length >= 2) warning = 'có nhiều số, lấy số đầu';
  else if (parts.length === 1) first = joined;
  if (first.length === 9 && !first.startsWith('0')) {
    first = `0${first}`;
    warning = 'thiếu số 0 đầu, đã thêm';
  }
  if (first.length < 10 || first.length > 11) return { error: 'số điện thoại không hợp lệ' };
  return warning ? { value: first, warning } : { value: first };
}

export function parseGender(v: unknown): Parsed<'male' | 'female'> {
  const s = fold(v);
  if (!s) return {};
  if (s === 'nam') return { value: 'male' };
  if (s === 'nu') return { value: 'female' };
  return { error: 'giới tính không rõ' };
}

export function parseIntCell(v: unknown): Parsed<number> {
  const s = text(v);
  if (!s) return {};
  const n = Number(s.replace(/,/g, '.'));
  if (!Number.isFinite(n)) return { error: 'không phải số' };
  return { value: Math.round(n) };
}
