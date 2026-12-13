import { fold, parseCccd, parseDateVN, parseGender, parsePhone, slug, text } from './normalize.js';
import type { Issue } from './report.js';
import { findHeader, type SheetData } from './sheet.js';

export interface EmployeeRow {
  row: number;
  cccd: string;
  fullName: string;
  gender?: 'male' | 'female';
  dob?: string;
  phone?: string;
  address?: string;
  cccdIssuedAt?: string;
  cccdIssuedPlace?: string;
  startDate?: string;
  title?: string;
  /** Trình độ văn hóa/bằng cấp ghi chữ trong file (mẫu nvbv). */
  education?: string;
  company?: string;
  /** Tên cán bộ nghiệp vụ như trong file, ví dụ "Nguyen Van A - CN1". */
  officer?: string;
  /** Chi nhánh của khách hàng (cột CHI NHÁNH) và phòng giao dịch: cùng tạo thành một mục tiêu. */
  groupName?: string;
  siteName?: string;
  certificates: Record<string, string>;
}

const WANTED = {
  company: ['cong ty'],
  officer: ['can bo nghiep vu'],
  group: ['chi nhanh'],
  site: ['phong giao dich'],
  cccd: ['cccd'],
  issuedAt: ['ngay cap'],
  issuedPlace: ['noi cap'],
  name: ['ho va ten'],
  gender: ['gioi tinh'],
  dob: ['nam sinh'],
  phone: ['so dt', 'so dien thoai'],
  address: ['dia chi'],
  startDate: ['ngay vao'],
  cert: ['chung chi'],
  ccnv: ['ccnv'],
  pccc: ['pccc'],
  ccht: ['ccht'],
  title: ['chuc vu'],
};

export function parseEmployees(sheets: SheetData[]): { rows: EmployeeRow[]; issues: Issue[] } {
  const issues: Issue[] = [];
  const rows: EmployeeRow[] = [];
  const sheet =
    sheets.find((s) => fold(s.name) === 'dsnv') ??
    sheets.find((s) => findHeader(s, WANTED, ['cccd', 'name']));
  if (!sheet) {
    return {
      rows,
      issues: [
        { sheet: '-', row: 0, severity: 'error', message: 'không tìm thấy sheet danh sách nhân viên' },
      ],
    };
  }
  const header = findHeader(sheet, WANTED, ['cccd', 'name']);
  if (!header) {
    return {
      rows,
      issues: [
        {
          sheet: sheet.name,
          row: 0,
          severity: 'error',
          message: 'không tìm thấy dòng tiêu đề (cần cột CCCD, HỌ VÀ TÊN)',
        },
      ],
    };
  }
  const c = header.columns;
  const seen = new Set<string>();
  const add = (row: number, column: string, severity: Issue['severity'], message: string) =>
    issues.push({ sheet: sheet.name, row, column, severity, message });

  for (const [rowNo, r] of [...sheet.rows.entries()].sort((a, b) => a[0] - b[0])) {
    if (rowNo <= header.headerRow) continue;
    const get = (k: keyof typeof WANTED) => (c[k] ? r[c[k]] : undefined);
    const name = text(get('name'));
    if (!name && !text(get('cccd'))) continue; // dòng trống hoặc dòng tổng
    if (!name) {
      add(rowNo, 'HỌ VÀ TÊN', 'error', 'thiếu họ tên');
      continue;
    }
    const cccd = parseCccd(get('cccd'));
    if (!cccd.value) {
      add(rowNo, 'CCCD', 'error', cccd.error ?? 'CCCD lỗi');
      continue;
    }
    if (seen.has(cccd.value)) {
      add(rowNo, 'CCCD', 'error', 'trùng CCCD trong file');
      continue;
    }
    seen.add(cccd.value);

    const emp: EmployeeRow = {
      row: rowNo,
      cccd: cccd.value,
      fullName: name.replace(/\s+/g, ' '),
      certificates: {},
    };
    const apply = <T>(
      p: { value?: T; warning?: string; error?: string },
      col: string,
      set: (v: T) => void,
    ) => {
      if (p.warning) add(rowNo, col, 'warning', p.warning);
      if (p.error) add(rowNo, col, 'warning', `${p.error}, bỏ qua trường này`);
      if (p.value !== undefined) set(p.value);
    };
    apply(parseGender(get('gender')), 'GIỚI TÍNH', (v) => (emp.gender = v));
    apply(parseDateVN(get('dob')), 'NĂM SINH', (v) => (emp.dob = v));
    apply(parseDateVN(get('issuedAt')), 'Ngày cấp', (v) => (emp.cccdIssuedAt = v));
    apply(parseDateVN(get('startDate')), 'NGÀY VÀO', (v) => (emp.startDate = v));
    apply(parsePhone(get('phone')), 'SỐ ĐT', (v) => (emp.phone = v));
    const set = (k: keyof EmployeeRow, v: string) => {
      if (v) (emp as unknown as Record<string, string>)[k] = v;
    };
    set('address', text(get('address')));
    set('cccdIssuedPlace', text(get('issuedPlace')));
    set('title', text(get('title')));
    set('company', text(get('company')));
    set('officer', text(get('officer')));
    set('groupName', text(get('group')));
    set('siteName', text(get('site')));
    for (const k of ['cert', 'ccnv', 'pccc', 'ccht'] as const) {
      const v = text(get(k));
      if (v) emp.certificates[k] = v;
    }
    rows.push(emp);
  }
  return { rows, issues };
}

/** Tách "Nguyen Van A - CN1" thành tên cán bộ và mã chi nhánh Sao Vàng ("cn1"). */
export function splitOfficer(raw: string): { name: string; branch?: string } {
  const m = /^(.*?)\s*[-–]\s*(cn\s*\d+)\s*$/i.exec(raw.trim());
  if (!m) return { name: raw.trim() };
  return { name: (m[1] ?? '').trim(), branch: (m[2] ?? '').replace(/\s+/g, '').toLowerCase() };
}

/** Mã mục tiêu ổn định theo (chi nhánh khách, phòng giao dịch): không dùng dữ liệu cá nhân. */
export function siteCode(group?: string, site?: string): string {
  const g = slug(group, 12) || 'x';
  const s = slug(site, 16) || 'chung';
  const base = `${g}-${s}`.slice(0, 30);
  return base;
}
