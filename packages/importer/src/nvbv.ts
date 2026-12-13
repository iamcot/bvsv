import { fold, parseDateVN, parsePhone, text } from './normalize.js';
import type { EmployeeRow } from './employees.js';
import type { Issue } from './report.js';
import { findHeader, type SheetData } from './sheet.js';

/**
 * Mẫu "nvbv": danh sách nhân viên bảo vệ do cán bộ nghiệp vụ lập (sheet NVBV, dòng tiêu đề ở dòng 2).
 * Kết quả cùng dạng `EmployeeRow` với mẫu DSNV nên dùng chung bước ghi DB.
 *
 *   Khu vực → chi nhánh của khách, Mục tiêu → phòng giao dịch (cặp này thành một mục tiêu),
 *   CBNV → cán bộ nghiệp vụ, CMND/CCCD → mã nhân viên (hash CCCD), CCHT/CCNV/PCCC → chứng chỉ.
 *   Không nhập: Số TK, Bank, Tham gia BHXH, Mã số nhân viên (mã riêng của file), QLCC, SYLL, XNHK/LLTP, GKSK,
 *   CCCD/CMND (cột đánh dấu có bản scan), Ghi chú, HS có/bổ sung.
 */
const WANTED = {
  officer: ['cbnv'],
  group: ['khu vuc'],
  site: ['muc tieu'],
  name: ['ho va ten'],
  dob: ['ngay sinh'],
  cccd: ['cmnd/cccd'],
  issuedAt: ['cap ngay'],
  issuedPlace: ['noi cap'],
  phone: ['so dien thoai', 'so dt'],
  title: ['chuc vu'],
  ccht: ['ccht'],
  ccnv: ['ccnv'],
  pccc: ['pccc'],
  education: ['bang cap/ trinh do', 'bang cap/trinh do'],
  startDate: ['ngay vao lam'],
};

/** Cột bắt buộc trong file nvbv: dùng cho thông báo và file mẫu. */
export const NVBV_HEADERS = [
  'Stt',
  'CBNV',
  'Khu vực',
  'Mục tiêu',
  'Số Tk',
  'Bank',
  'Tham Gia BHXH',
  'Mã số nhân viên',
  'Họ và tên',
  'Ngày sinh',
  'Độ tuổi',
  'CMND/CCCD',
  'Cấp ngày',
  'Nơi cấp',
  'Nơi thường trú Cũ',
  'ĐỊA CHỈ MỚI',
  'Số điện thoại',
  'Chức vụ',
  'QLCC',
  'CCHT',
  'CCNV',
  'PCCC',
  'SYLL',
  'Bằng cấp/ Trình độ',
  'XNHK/ LLTP',
  'GKSK',
  'CCCD/CMND',
  'GHI CHÚ',
  'Ngày vào làm',
  'HS CÓ/BỔ SUNG',
  'Gh chú',
];

/** Ngày có thể gõ "10'2023" hoặc có khoảng trắng thừa. */
function dateOf(v: unknown) {
  return parseDateVN(typeof v === 'string' ? v.replace(/['’`]/g, '/').trim() : v);
}

/** CCCD 12 số. Excel hay mất số 0 đầu nên 11 số thì thêm 0 (cảnh báo); CMND 9 số và độ dài khác là lỗi. */
function cccdOf(v: unknown): { value?: string; warning?: string; error?: string } {
  const d = text(v).replace(/\D/g, '');
  if (!d) return { error: 'thiếu CCCD' };
  if (d.length === 12) return { value: d };
  if (d.length === 11) return { value: `0${d}`, warning: 'CCCD 11 số (mất số 0 đầu), đã thêm 0' };
  if (d.length === 9) return { error: 'CMND 9 số, cần CCCD 12 số' };
  return { error: `CCCD có ${d.length} chữ số, cần 12` };
}

const OFFICER_WANTED = {
  name: ['ho ten'],
  dob: ['nam sinh'],
  cccd: ['so cccd'],
  issuedAt: ['cap ngay', 'cap ngay:'],
  issuedPlace: ['noi cap'],
  phone: ['so dt'],
  title: ['chuc vu'],
};

/** Sheet CBNV: hồ sơ cán bộ nghiệp vụ (cột CBNV của sheet NVBV trỏ tới Họ tên ở đây). */
function parseOfficers(sheets: SheetData[], issues: Issue[]): EmployeeRow[] {
  const out: EmployeeRow[] = [];
  const sheet = sheets.find((s) => fold(s.name) === 'cbnv');
  const header = sheet && findHeader(sheet, OFFICER_WANTED, ['name', 'cccd']);
  if (!sheet || !header) return out;
  const c = header.columns;
  const seen = new Set<string>();
  const add = (row: number, column: string, severity: Issue['severity'], message: string) =>
    issues.push({ sheet: sheet.name, row, column, severity, message });
  for (const [rowNo, r] of [...sheet.rows.entries()].sort((a, b) => a[0] - b[0])) {
    if (rowNo <= header.headerRow) continue;
    const get = (k: keyof typeof OFFICER_WANTED) => (c[k] ? r[c[k]] : undefined);
    const name = text(get('name')).replace(/\s+/g, ' ');
    if (!name) continue;
    const cccd = cccdOf(get('cccd'));
    if (!cccd.value) {
      add(rowNo, 'SỐ CCCD', 'error', `${cccd.error ?? 'CCCD lỗi'} (cán bộ nghiệp vụ, không tạo hồ sơ)`);
      continue;
    }
    if (cccd.warning) add(rowNo, 'SỐ CCCD', 'warning', cccd.warning);
    if (seen.has(cccd.value)) continue;
    seen.add(cccd.value);
    const emp: EmployeeRow = { row: rowNo, cccd: cccd.value, fullName: name, certificates: {} };
    const apply = <T>(
      p: { value?: T; warning?: string; error?: string },
      col: string,
      set: (v: T) => void,
    ) => {
      if (p.warning) add(rowNo, col, 'warning', p.warning);
      if (p.error) add(rowNo, col, 'warning', `${p.error}, bỏ qua trường này`);
      if (p.value !== undefined) set(p.value);
    };
    const dobRaw = get('dob');
    // Chỉ có năm sinh (vd. 1974) thì không đoán ngày.
    if (!/^\d{4}$/.test(text(dobRaw))) apply(dateOf(dobRaw), 'NĂM SINH', (v) => (emp.dob = v));
    apply(dateOf(get('issuedAt')), 'Cấp ngày', (v) => (emp.cccdIssuedAt = v));
    apply(parsePhone(get('phone')), 'SỐ ĐT', (v) => (emp.phone = v));
    const place = text(get('issuedPlace')).replace(/^tại\s*:\s*/i, '');
    if (place) emp.cccdIssuedPlace = place;
    if (text(get('title'))) emp.title = text(get('title'));
    out.push(emp);
  }
  return out;
}

export function parseNvbv(sheets: SheetData[]): {
  rows: EmployeeRow[];
  officerRows: EmployeeRow[];
  issues: Issue[];
} {
  const issues: Issue[] = [];
  const rows: EmployeeRow[] = [];
  const officerRows: EmployeeRow[] = [];
  const need = ['cccd', 'name'];
  const sheet =
    sheets.find((s) => fold(s.name) === 'nvbv' && findHeader(s, WANTED, need)) ??
    sheets.find((s) => findHeader(s, WANTED, [...need, 'group', 'site']));
  if (!sheet) {
    return {
      rows,
      officerRows,
      issues: [
        {
          sheet: '-',
          row: 0,
          severity: 'error',
          message: 'không tìm thấy sheet nvbv (cần cột Khu vực, Mục tiêu, Họ và tên, CMND/CCCD)',
        },
      ],
    };
  }
  const header = findHeader(sheet, WANTED, need);
  if (!header) return { rows, officerRows, issues };
  const c = header.columns;
  const firstRow = new Map<string, number>();
  const add = (row: number, column: string, severity: Issue['severity'], message: string) =>
    issues.push({ sheet: sheet.name, row, column, severity, message });

  for (const [rowNo, r] of [...sheet.rows.entries()].sort((a, b) => a[0] - b[0])) {
    if (rowNo <= header.headerRow) continue;
    const get = (k: keyof typeof WANTED) => (c[k] ? r[c[k]] : undefined);
    const name = text(get('name')).replace(/\s+/g, ' ');
    if (!name && !text(get('cccd'))) continue;
    if (!name) {
      add(rowNo, 'Họ và tên', 'error', 'thiếu họ tên');
      continue;
    }
    const cccd = cccdOf(get('cccd'));
    if (!cccd.value) {
      add(rowNo, 'CMND/CCCD', 'error', cccd.error ?? 'CCCD lỗi');
      continue;
    }
    if (cccd.warning) add(rowNo, 'CMND/CCCD', 'warning', cccd.warning);
    const dup = firstRow.get(cccd.value);
    if (dup) {
      add(rowNo, 'CMND/CCCD', 'warning', `trùng CCCD với dòng ở trên (mục tiêu khác), chỉ nhập dòng đầu`);
      continue;
    }
    firstRow.set(cccd.value, rowNo);

    const emp: EmployeeRow = { row: rowNo, cccd: cccd.value, fullName: name, certificates: {} };
    const apply = <T>(
      p: { value?: T; warning?: string; error?: string },
      col: string,
      set: (v: T) => void,
    ) => {
      if (p.warning) add(rowNo, col, 'warning', p.warning);
      if (p.error) add(rowNo, col, 'warning', `${p.error}, bỏ qua trường này`);
      if (p.value !== undefined) set(p.value);
    };
    apply(dateOf(get('dob')), 'Ngày sinh', (v) => (emp.dob = v));
    apply(dateOf(get('issuedAt')), 'Cấp ngày', (v) => (emp.cccdIssuedAt = v));
    apply(dateOf(get('startDate')), 'Ngày vào làm', (v) => (emp.startDate = v));
    apply(parsePhone(get('phone')), 'Số điện thoại', (v) => (emp.phone = v));
    const str = (k: keyof typeof WANTED) => text(get(k)).replace(/\s+/g, ' ');
    if (str('issuedPlace')) emp.cccdIssuedPlace = str('issuedPlace');
    if (str('title')) emp.title = str('title');
    if (str('education')) emp.education = str('education').slice(0, 50);
    if (str('officer')) emp.officer = str('officer');
    if (str('group')) emp.groupName = str('group');
    if (str('site')) emp.siteName = str('site');
    for (const k of ['ccht', 'ccnv', 'pccc'] as const) if (str(k)) emp.certificates[k] = str(k);
    rows.push(emp);
  }
  officerRows.push(...parseOfficers(sheets, issues));
  const known = new Set(officerRows.map((o) => fold(o.fullName)));
  const missing = new Set(
    rows.map((r) => r.officer).filter((o): o is string => Boolean(o) && !known.has(fold(o ?? ''))),
  );
  for (const m of missing)
    issues.push({
      sheet: sheet.name,
      row: 0,
      column: 'CBNV',
      severity: 'warning',
      message: `cán bộ "${m}" không có trong sheet CBNV: vẫn tạo tài khoản, không có hồ sơ nhân sự`,
    });
  return { rows, officerRows, issues };
}
