/** Dữ liệu giả cho các màn vận hành/chấm công. Toàn bộ là dữ liệu bịa để minh họa. */

export const TODAY = 'Thứ năm 10/12/2026';

// ---- Bảng trực ca ----
export type SiteLive = {
  code: string;
  name: string;
  region: 'Miền Bắc' | 'Miền Trung' | 'Miền Nam';
  shift: string;
  planned: number;
  present: number;
  lead: string;
  single?: boolean;
  state: 'ok' | 'warn' | 'bad' | 'idle';
  note: string;
  x: number;
  y: number;
};

export const SITES_LIVE: SiteLive[] = [
  {
    code: 'MT-0142',
    name: 'KCN Tân Bình – Nhà máy A',
    region: 'Miền Nam',
    shift: '07:00–19:00',
    planned: 8,
    present: 6,
    lead: 'Trần Minh Q.',
    state: 'bad',
    note: 'Thủng 2 vị trí',
    x: 38,
    y: 52,
  },
  {
    code: 'MT-0217',
    name: 'Ngân hàng X – PGD Bến Thành',
    region: 'Miền Nam',
    shift: '07:30–17:30',
    planned: 1,
    present: 0,
    lead: 'Phạm Văn T.',
    single: true,
    state: 'bad',
    note: 'Chốt lẻ chưa vào ca',
    x: 62,
    y: 60,
  },
  {
    code: 'MT-0088',
    name: 'Tòa nhà Saigon Center (giả)',
    region: 'Miền Nam',
    shift: '06:00–18:00',
    planned: 12,
    present: 12,
    lead: 'Ngô Thị H.',
    state: 'ok',
    note: 'Đủ người',
    x: 22,
    y: 30,
  },
  {
    code: 'MT-0301',
    name: 'Trường quốc tế Q.7 (giả)',
    region: 'Miền Nam',
    shift: '08:00–20:00',
    planned: 4,
    present: 2,
    lead: 'Lê Hoàng P.',
    state: 'warn',
    note: 'Sắp tới giờ vào ca',
    x: 74,
    y: 40,
  },
  {
    code: 'MT-0175',
    name: 'Kho Logistics Thủ Đức (giả)',
    region: 'Miền Nam',
    shift: '07:00–07:00',
    planned: 6,
    present: 6,
    lead: 'Võ Văn K.',
    state: 'ok',
    note: 'Đủ người',
    x: 55,
    y: 24,
  },
  {
    code: 'MT-0233',
    name: 'Ngân hàng Y – CN Quận 3',
    region: 'Miền Nam',
    shift: '07:30–17:30',
    planned: 1,
    present: 1,
    lead: 'Phạm Văn T.',
    single: true,
    state: 'ok',
    note: 'Đủ người',
    x: 30,
    y: 72,
  },
  {
    code: 'MT-0410',
    name: 'Khu đô thị Riverside Hà Nội (giả)',
    region: 'Miền Bắc',
    shift: '06:00–18:00',
    planned: 14,
    present: 14,
    lead: 'Đặng Quốc V.',
    state: 'ok',
    note: 'Đủ người',
    x: 48,
    y: 80,
  },
  {
    code: 'MT-0455',
    name: 'Nhà máy Quế Võ – Cổng 1 (giả)',
    region: 'Miền Bắc',
    shift: '07:00–19:00',
    planned: 18,
    present: 16,
    lead: 'Bùi Thanh D.',
    state: 'warn',
    note: 'Thiếu 2 người',
    x: 82,
    y: 70,
  },
  {
    code: 'MT-0502',
    name: 'Bệnh viện Đa khoa Vinh (giả)',
    region: 'Miền Trung',
    shift: '07:00–19:00',
    planned: 8,
    present: 8,
    lead: 'Hoàng Hữu H.',
    state: 'ok',
    note: 'Đủ người',
    x: 14,
    y: 52,
  },
  {
    code: 'MT-0530',
    name: 'Siêu thị Sơn Trà (giả)',
    region: 'Miền Trung',
    shift: '08:00–20:00',
    planned: 3,
    present: 0,
    lead: 'Trần Minh L.',
    state: 'idle',
    note: 'Chưa tới ca',
    x: 88,
    y: 24,
  },
];

// ---- Cảnh báo ----
export type Alert = {
  id: string;
  level: 'bad' | 'warn';
  title: string;
  detail: string;
  site: string;
  minutes: number;
  status: 'open' | 'ack' | 'closed';
  owner?: string;
};
export const ALERTS: Alert[] = [
  {
    id: 'CB-301',
    level: 'bad',
    title: 'Thủng 2 vị trí – Nhà máy A',
    detail: 'Cổng 2, Kho thành phẩm. Đã báo cán bộ Q. lúc 07:01, leo thang HC lúc 07:16.',
    site: 'MT-0142',
    minutes: 16,
    status: 'open',
  },
  {
    id: 'CB-302',
    level: 'bad',
    title: 'Chốt lẻ chưa vào ca – PGD Bến Thành',
    detail: 'Lịch: Võ Văn K. Cán bộ P. đã nhận, đang gọi xác nhận.',
    site: 'MT-0217',
    minutes: 10,
    status: 'ack',
    owner: 'Phạm Văn T.',
  },
  {
    id: 'CB-303',
    level: 'warn',
    title: 'Quên check-out ca đêm – 4 người',
    detail: 'Khóa công lúc 09:00, cần đơn giải trình nếu quá hạn.',
    site: 'MT-0175',
    minutes: 74,
    status: 'open',
  },
  {
    id: 'CB-298',
    level: 'warn',
    title: 'Thiếu 2 người – Quế Võ Cổng 1',
    detail: 'Định biên 18, đã vào 16. Có 2 người xin nghỉ đột xuất.',
    site: 'MT-0455',
    minutes: 35,
    status: 'ack',
    owner: 'Bùi Thanh D.',
  },
  {
    id: 'CB-290',
    level: 'bad',
    title: 'Chấm FaceID khớp thấp (0,61)',
    detail: 'Chuyển sang xác nhận thủ công, đã có ảnh đối chiếu.',
    site: 'MT-0088',
    minutes: 120,
    status: 'closed',
    owner: 'Ngô Thị H.',
  },
];

// ---- Điều động ----
export type Dispatch = {
  id: string;
  employee: string;
  from: string;
  to: string;
  start: string;
  end: string;
  reason: string;
  status: 'draft' | 'active' | 'expired' | 'cancelled';
};
export const DISPATCHES: Dispatch[] = [
  {
    id: 'DD-0412',
    employee: 'Phạm Quốc Dũng',
    from: 'Kho Logistics Thủ Đức',
    to: 'KCN Tân Bình – Nhà máy A',
    start: '06/12 06:40',
    end: '06/12 19:00',
    reason: 'Thiếu người cổng 2 do nghỉ ốm',
    status: 'expired',
  },
  {
    id: 'DD-0418',
    employee: 'Võ Văn Khoa',
    from: 'Tòa nhà Saigon Center',
    to: 'Trường quốc tế Q.7',
    start: '10/12 08:00',
    end: '12/12 20:00',
    reason: 'Bổ sung định biên 3 ngày',
    status: 'active',
  },
  {
    id: 'DD-0419',
    employee: 'Lê Thị Cúc',
    from: 'Ngân hàng Y – CN Quận 3',
    to: 'Ngân hàng X – PGD Bến Thành',
    start: '10/12 07:30',
    end: '10/12 17:30',
    reason: 'Thay chốt lẻ vắng ca',
    status: 'draft',
  },
  {
    id: 'DD-0405',
    employee: 'Nguyễn Văn An',
    from: 'Nhà máy Quế Võ',
    to: 'Khu đô thị Riverside',
    start: '01/12 06:00',
    end: '03/12 18:00',
    reason: 'Hỗ trợ sự kiện',
    status: 'cancelled',
  },
];

// ---- Bảng công ----
export type DayCode = 'ok' | 'n' | 'l' | 'a' | 'o' | 'f';
export type TimesheetRow = {
  id: string;
  name: string;
  cccd: string;
  days: { c: DayCode; v: string }[]; // 31 ngày
  total: number;
  hours: number;
  night: number;
  sites: number;
  flag?: string;
};
const d = (
  c: DayCode,
  v = c === 'ok' ? '1' : c === 'o' ? '–' : c === 'a' ? 'V' : '1',
): { c: DayCode; v: string } => ({ c, v });
function mk(pattern: string): { c: DayCode; v: string }[] {
  // pattern 31 ký tự: k=đủ ca, n=đêm, l=muộn, a=vắng, o=nghỉ/chưa, f=điều chỉnh
  return pattern
    .padEnd(31, 'o')
    .slice(0, 31)
    .split('')
    .map((ch) => {
      if (ch === 'k') return d('ok');
      if (ch === 'n') return d('n', '1,5');
      if (ch === 'l') return d('l', '0,9');
      if (ch === 'a') return d('a');
      if (ch === 'f') return d('f', '1*');
      return d('o');
    });
}
export const TIMESHEET: TimesheetRow[] = [
  {
    id: 't1',
    name: 'Nguyễn Văn An',
    cccd: '0791****2345',
    days: mk('kknokkkllkkoooooooooooooooooooo'),
    total: 10.5,
    hours: 124,
    night: 24,
    sites: 2,
  },
  {
    id: 't2',
    name: 'Trần Văn Bình',
    cccd: '0792****8810',
    days: mk('nonononofnoooooooooooooooooooo'),
    total: 15,
    hours: 120,
    night: 40,
    sites: 1,
  },
  {
    id: 't3',
    name: 'Lê Thị Cúc',
    cccd: '0801****1102',
    days: mk('kkkkakkkkkoooooooooooooooooooo'),
    total: 9,
    hours: 108,
    night: 0,
    sites: 1,
  },
  {
    id: 't4',
    name: 'Võ Văn Khoa',
    cccd: '0795****6671',
    days: mk('kkkaaaoooooooooooooooooooooooo'),
    total: 3,
    hours: 30,
    night: 0,
    sites: 1,
    flag: 'NGHI NGHỈ NGANG',
  },
  {
    id: 't5',
    name: 'Phạm Quốc Dũng',
    cccd: '0790****0457',
    days: mk('kkkkkfkkkkoooooooooooooooooooo'),
    total: 10,
    hours: 120,
    night: 0,
    sites: 3,
    flag: 'ĐIỀU ĐỘNG',
  },
  {
    id: 't6',
    name: 'Hoàng Thanh Hải',
    cccd: '0794****3321',
    days: mk('kkkkkkkkkkoooooooooooooooooooo'),
    total: 10,
    hours: 120,
    night: 0,
    sites: 1,
  },
];
export const LOCKED_UNTIL_DAY = 9;
export const DAY_LABELS: Record<DayCode, string> = {
  ok: 'Đủ ca',
  n: 'Ca đêm/24h',
  l: 'Đi muộn',
  a: 'Vắng',
  o: 'Nghỉ / chưa tới',
  f: 'Có điều chỉnh từ đơn đã duyệt',
};

export const DAY_EVENTS = [
  { t: '06:52', text: 'Chấm vào bằng FaceID (khớp 0,93) tại KCN Tân Bình – Nhà máy A', by: 'Trần Minh Q.' },
  { t: '07:10', text: 'Lệnh điều động nháp tự tạo, chưa xác nhận', by: 'Hệ thống' },
  { t: '19:03', text: 'Chấm ra bằng QR', by: 'Trần Minh Q.' },
  { t: '07/12 09:05', text: 'Điều chỉnh công từ đơn GT-1207 (duyệt cấp 2)', by: 'Trưởng phòng HC' },
];

// ---- Đơn giải trình ----
export type Request = {
  id: string;
  employee: string;
  day: string;
  type: string;
  by: string;
  step: 0 | 1 | 2;
  steps: number;
  status: 'pending' | 'approved' | 'rejected';
  reason: string;
  log: { t: string; text: string }[];
};
export const REQUESTS: Request[] = [
  {
    id: 'GT-1207',
    employee: 'Phạm Quốc Dũng',
    day: '06/12 · ca ngày',
    type: 'Điều động đột xuất',
    by: 'Trần Minh Q.',
    step: 1,
    steps: 2,
    status: 'pending',
    reason:
      'Thiếu người cổng 2 do nghỉ ốm đột xuất, điều anh Dũng từ Kho Thủ Đức sang lúc 06:40, chưa kịp lập lệnh điều động.',
    log: [
      {
        t: '06/12 06:52',
        text: 'Chấm FaceID tại Nhà máy A bởi Trần Minh Q. (khớp 0,93), người ngoài danh sách',
      },
      { t: '06/12 07:10', text: 'Lệnh điều động nháp tự tạo, chưa xác nhận' },
      { t: '07/12 08:31', text: 'Lập đơn GT-1207' },
      { t: '07/12 09:05', text: 'HC chi nhánh duyệt cấp 1' },
    ],
  },
  {
    id: 'GT-1211',
    employee: 'Trần Văn Bình',
    day: '07/12 · ca 24h',
    type: 'Quên check-out',
    by: 'Phạm Văn T.',
    step: 0,
    steps: 2,
    status: 'pending',
    reason: 'Bàn giao ca trễ, quên chấm ra.',
    log: [{ t: '08/12 08:10', text: 'Lập đơn GT-1211' }],
  },
  {
    id: 'GT-1214',
    employee: 'Lê Thị Cúc',
    day: '05/12 · ca ngày',
    type: 'Mất mạng tại mục tiêu',
    by: 'Ngô Thị H.',
    step: 0,
    steps: 1,
    status: 'pending',
    reason: 'Mất sóng 4G cả buổi sáng, đã chụp ảnh sổ giao ca.',
    log: [{ t: '06/12 08:40', text: 'Lập đơn GT-1214' }],
  },
  {
    id: 'GT-1198',
    employee: 'Nguyễn Văn An',
    day: '03/12 · ca đêm',
    type: 'Chấm nhầm người',
    by: 'Trần Minh Q.',
    step: 2,
    steps: 2,
    status: 'approved',
    reason: 'Chấm nhầm sang nhân viên cùng tổ.',
    log: [
      { t: '04/12 09:00', text: 'Lập đơn GT-1198' },
      { t: '04/12 11:20', text: 'Duyệt cấp 2, công đã cập nhật' },
    ],
  },
  {
    id: 'GT-1190',
    employee: 'Võ Văn Khoa',
    day: '04/12 · ca ngày',
    type: 'Quên chấm vào',
    by: 'Lê Hoàng P.',
    step: 1,
    steps: 2,
    status: 'rejected',
    reason: 'Không có bằng chứng có mặt.',
    log: [
      { t: '05/12 08:00', text: 'Lập đơn GT-1190' },
      { t: '05/12 14:00', text: 'Từ chối: thiếu bằng chứng' },
    ],
  },
];

// ---- Kỳ công ----
export const PERIODS = [
  {
    id: '2026-12',
    label: 'Tháng 12/2026',
    range: '01/12 – 31/12',
    status: 'Đang mở',
    lockedDays: 9,
    cls: 'p-warn',
  },
  {
    id: '2026-11',
    label: 'Tháng 11/2026',
    range: '01/11 – 30/11',
    status: 'Đã chốt',
    lockedDays: 30,
    cls: 'p-ok',
  },
  {
    id: '2026-10',
    label: 'Tháng 10/2026',
    range: '01/10 – 31/10',
    status: 'Đã chốt',
    lockedDays: 31,
    cls: 'p-ok',
  },
];

// ---- Nhật ký ----
export const AUDIT = [
  {
    t: '10/12 07:48:02',
    user: 'Trần Minh Q.',
    action: 'Chấm công FaceID',
    target: 'Nguyễn Văn An · MT-0142',
    ip: '27.65.x.x',
  },
  { t: '10/12 07:30:11', user: 'Admin', action: 'Xem CCCD đầy đủ', target: 'Võ Văn Khoa', ip: '14.241.x.x' },
  {
    t: '09/12 16:20:45',
    user: 'Trưởng phòng HC',
    action: 'Duyệt đơn giải trình',
    target: 'GT-1198',
    ip: '14.241.x.x',
  },
  { t: '09/12 09:00:00', user: 'Hệ thống', action: 'Khóa công ngày 08/12', target: 'Toàn công ty', ip: '–' },
  { t: '08/12 15:02:19', user: 'Admin', action: 'Tạo lệnh điều động', target: 'DD-0418', ip: '14.241.x.x' },
  {
    t: '08/12 10:44:30',
    user: 'Lê Hoàng P.',
    action: 'Đăng nhập thất bại',
    target: 'Sai mật khẩu (lần 2)',
    ip: '113.161.x.x',
  },
];

// ---- Mẫu ca & phân ca ----
export const SHIFTS = [
  {
    code: 'CA-NGAY',
    name: 'Ca ngày 12h',
    time: '07:00–19:00',
    window: '06:00–08:00 vào · 18:00–22:00 ra',
    night: 'Không',
    work: '1,0',
  },
  {
    code: 'CA-DEM',
    name: 'Ca đêm 12h',
    time: '19:00–07:00',
    window: '17:00–22:00 vào · 06:00–09:00 ra',
    night: '22:00–06:00',
    work: '1,5',
  },
  {
    code: 'CA-24H',
    name: 'Ca 24 giờ',
    time: '07:00–07:00',
    window: '06:00–08:00',
    night: '22:00–06:00',
    work: '3,0',
  },
  {
    code: 'CA-HC',
    name: 'Hành chính',
    time: '07:30–17:30',
    window: '06:30–08:30',
    night: 'Không',
    work: '1,0',
  },
];
export const HOLIDAYS = [
  { date: '01/01/2027', name: 'Tết Dương lịch' },
  { date: '04/02/2027', name: 'Tết Nguyên đán (30 Tết)' },
  { date: '30/04/2027', name: 'Giải phóng miền Nam' },
];
export const ROSTER_SITES = [
  'KCN Tân Bình – Nhà máy A',
  'Tòa nhà Saigon Center',
  'Trường quốc tế Q.7',
  'Kho Logistics Thủ Đức',
];
export const WEEK_DAYS = ['T2 07/12', 'T3 08/12', 'T4 09/12', 'T5 10/12', 'T6 11/12', 'T7 12/12', 'CN 13/12'];
export const ROSTER: Record<string, string[][]> = {
  'KCN Tân Bình – Nhà máy A': [
    ['8 ngày'],
    ['8 ngày'],
    ['8 ngày'],
    ['8 ngày'],
    ['8 ngày'],
    ['6 ngày'],
    ['4 ngày'],
  ],
  'Tòa nhà Saigon Center': [
    ['12 ngày'],
    ['12 ngày'],
    ['12 ngày'],
    ['12 ngày'],
    ['12 ngày'],
    ['10 ngày'],
    ['10 ngày'],
  ],
  'Trường quốc tế Q.7': [['4 ngày'], ['4 ngày'], ['4 ngày'], ['4 ngày'], ['4 ngày'], ['2 ngày'], ['0']],
  'Kho Logistics Thủ Đức': [['6 24h'], ['6 24h'], ['6 24h'], ['6 24h'], ['6 24h'], ['6 24h'], ['6 24h']],
};

// ---- Báo cáo ----
export const REPORT_BY_SITE = [
  { name: 'KCN Tân Bình – Nhà máy A', planned: 240, actual: 226 },
  { name: 'Tòa nhà Saigon Center', planned: 372, actual: 372 },
  { name: 'Trường quốc tế Q.7', planned: 124, actual: 110 },
  { name: 'Kho Logistics Thủ Đức', planned: 186, actual: 181 },
  { name: 'Ngân hàng X – PGD Bến Thành', planned: 31, actual: 27 },
];
export const REPORT_METHODS = [
  { label: 'Khuôn mặt', pct: 87 },
  { label: 'QR', pct: 9 },
  { label: 'Chọn tay', pct: 3 },
  { label: 'Từ xa', pct: 1 },
];

// ---- Tài khoản & quyền ----
export const USERS = [
  {
    name: 'Quản trị viên',
    login: 'admin',
    role: 'Quản trị hệ thống',
    scope: 'Toàn công ty',
    status: 'Hoạt động',
    last: '10/12 07:30',
  },
  {
    name: 'Trưởng phòng HC',
    login: 'tp.hc',
    role: 'Hành chính',
    scope: 'Toàn công ty',
    status: 'Hoạt động',
    last: '09/12 16:20',
  },
  {
    name: 'Trần Minh Q.',
    login: 'q.tran',
    role: 'Cán bộ chỉ huy',
    scope: 'MT-0142, MT-0088',
    status: 'Hoạt động',
    last: '10/12 07:48',
  },
  {
    name: 'Lê Hoàng P.',
    login: 'p.le',
    role: 'Cán bộ chỉ huy',
    scope: 'MT-0301',
    status: 'Tạm khóa',
    last: '08/12 10:44',
  },
  {
    name: 'Kế toán lương',
    login: 'ketoan',
    role: 'Kế toán',
    scope: 'Toàn công ty (chỉ đọc)',
    status: 'Hoạt động',
    last: '05/12 14:00',
  },
];
export const ROLES = ['Quản trị hệ thống', 'Ban lãnh đạo', 'Hành chính', 'Cán bộ chỉ huy', 'Kế toán'];
