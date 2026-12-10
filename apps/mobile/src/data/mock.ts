/** Dữ liệu GIẢ để dựng giao diện. Mọi tên, mã, số điện thoại đều bịa. */
import type { Alert, AttendanceEvent, Dispatch, Guard, Officer, RosterEntry, Site } from '../types';

/** Đồng hồ mô phỏng: 10/12/2026 08:10 (giờ VN), chạy tiếp theo thời gian thực. */
export const CLOCK_BASE = Date.parse('2026-12-10T08:10:00+07:00');

export const OFFICER: Officer = {
  id: 'u1',
  name: 'Trần Minh Quang',
  title: 'Cán bộ nghiệp vụ',
  branch: 'CN Hồ Chí Minh',
  region: 'Miền Nam',
  phone: '0900 000 001',
  siteIds: ['s1', 's2', 's3', 's4'],
};

const h = (hh: number, mm = 0) => hh * 60 + mm;

export const SITES: Site[] = [
  {
    id: 's1',
    code: 'MT-0101',
    name: 'Ngân hàng X – CN Quận 1',
    address: '12 Nguyễn Huệ, Q.1, TP.HCM',
    region: 'Miền Nam',
    branch: 'CN Hồ Chí Minh',
    shiftStartMin: h(7),
    shiftEndMin: h(19),
    isolated: false,
    posts: [
      { id: 'p1', name: 'Cổng chính', required: 2 },
      { id: 'p2', name: 'Bãi xe', required: 1 },
      { id: 'p3', name: 'Sảnh giao dịch', required: 1 },
    ],
  },
  {
    id: 's2',
    code: 'MT-0142',
    name: 'KCN Tân Bình – Nhà máy A',
    address: 'Đường số 5, KCN Tân Bình',
    region: 'Miền Nam',
    branch: 'CN Hồ Chí Minh',
    shiftStartMin: h(7),
    shiftEndMin: h(19),
    isolated: false,
    posts: [
      { id: 'p4', name: 'Cổng 1', required: 2 },
      { id: 'p5', name: 'Cổng 2', required: 1 },
      { id: 'p6', name: 'Tuần tra', required: 2 },
    ],
  },
  {
    id: 's3',
    code: 'MT-0230',
    name: 'Kho hàng Y – Củ Chi',
    address: 'QL22, xã Tân Phú Trung, Củ Chi',
    region: 'Miền Nam',
    branch: 'CN Hồ Chí Minh',
    shiftStartMin: h(6),
    shiftEndMin: h(18),
    isolated: true,
    posts: [{ id: 'p7', name: 'Chốt kho', required: 1 }],
  },
  {
    id: 's4',
    code: 'MT-0188',
    name: 'Chung cư Z – Thủ Đức',
    address: '88 Võ Văn Ngân, TP. Thủ Đức',
    region: 'Miền Nam',
    branch: 'CN Hồ Chí Minh',
    shiftStartMin: h(19),
    shiftEndMin: h(7),
    isolated: false,
    posts: [
      { id: 'p8', name: 'Cổng chính', required: 2 },
      { id: 'p9', name: 'Hầm xe', required: 1 },
    ],
  },
  // Mục tiêu của cán bộ khác (để minh họa điều động đột xuất)
  {
    id: 's5',
    code: 'MT-0305',
    name: 'Trung tâm thương mại W – Q.7',
    address: 'Nguyễn Lương Bằng, Q.7',
    region: 'Miền Nam',
    branch: 'CN Hồ Chí Minh',
    shiftStartMin: h(8),
    shiftEndMin: h(22),
    isolated: false,
    posts: [{ id: 'p10', name: 'Cổng chính', required: 3 }],
  },
];

const FIRST = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô'];
const MID = ['Văn', 'Đức', 'Minh', 'Quốc', 'Hữu', 'Thanh', 'Anh', 'Công'];
const LAST = [
  'An',
  'Bình',
  'Cường',
  'Dũng',
  'Hải',
  'Hùng',
  'Khánh',
  'Lâm',
  'Nam',
  'Phong',
  'Quân',
  'Sơn',
  'Tài',
  'Thắng',
  'Trung',
  'Tuấn',
  'Việt',
  'Long',
  'Hiếu',
  'Đạt',
];

function gen(i: number): string {
  return `${FIRST[i % FIRST.length]} ${MID[(i * 3) % MID.length]} ${LAST[i % LAST.length]}`;
}

let seq = 0;
function g(partial: Partial<Guard> & Pick<Guard, 'homeSiteId'>): Guard {
  const i = seq++;
  return {
    id: `g${i + 1}`,
    code: `BV${String(1000 + i).padStart(5, '0')}`,
    name: gen(i),
    phone: `09${String(10000000 + i * 7919).slice(0, 8)}`,
    level: 'Bảo vệ',
    region: 'Miền Nam',
    branch: 'CN Hồ Chí Minh',
    manager: OFFICER.name,
    ...partial,
  };
}

export const GUARDS: Guard[] = [
  // s1 (4 người, 1 thiếu: Bãi xe)
  g({ homeSiteId: 's1', level: 'Tổ trưởng' }),
  g({ homeSiteId: 's1' }),
  g({ homeSiteId: 's1' }),
  // s2 (5 người)
  g({ homeSiteId: 's2', level: 'Đội trưởng' }),
  g({ homeSiteId: 's2' }),
  g({ homeSiteId: 's2' }),
  g({ homeSiteId: 's2' }),
  g({ homeSiteId: 's2' }),
  // s3 chốt lẻ
  g({ homeSiteId: 's3' }),
  // s4 ca đêm
  g({ homeSiteId: 's4', level: 'Tổ trưởng' }),
  g({ homeSiteId: 's4' }),
  g({ homeSiteId: 's4' }),
  // chỉ huy các mục tiêu
  g({ homeSiteId: 's1', level: 'Chỉ huy mục tiêu' }),
  // Cán bộ khác, cùng chi nhánh (mục tiêu s5)
  ...Array.from({ length: 4 }, () => g({ homeSiteId: 's5', manager: 'Lý Hoàng Nam' })),
  g({ homeSiteId: 's5', manager: 'Lý Hoàng Nam', level: 'Đội trưởng' }),
  // Dự phòng, chưa gán mục tiêu
  ...Array.from({ length: 3 }, () => g({ homeSiteId: null, manager: 'Lý Hoàng Nam' })),
  // Chi nhánh khác
  ...Array.from({ length: 4 }, () =>
    g({ homeSiteId: null, branch: 'CN Bình Dương', manager: 'Phan Quốc Bảo' }),
  ),
  g({ homeSiteId: null, branch: 'CN Bình Dương', manager: 'Phan Quốc Bảo', level: 'Cán bộ nghiệp vụ' }),
  ...Array.from({ length: 3 }, () =>
    g({ homeSiteId: null, region: 'Miền Bắc', branch: 'CN Hà Nội', manager: 'Đinh Công Sơn' }),
  ),
  g({
    homeSiteId: null,
    region: 'Miền Bắc',
    branch: 'CN Hà Nội',
    manager: 'Đinh Công Sơn',
    level: 'Chỉ huy mục tiêu',
  }),
  g({
    homeSiteId: null,
    region: 'Miền Trung',
    branch: 'CN Đà Nẵng',
    manager: 'Hồ Văn Tín',
    level: 'Đội trưởng',
  }),
  g({ homeSiteId: null, region: 'Miền Trung', branch: 'CN Đà Nẵng', manager: 'Hồ Văn Tín' }),
];

const postsOf = (siteId: string) => SITES.find((s) => s.id === siteId)!.posts;

/** Danh sách quân số theo lịch ca hôm nay. */
export const ROSTER: RosterEntry[] = (() => {
  const out: RosterEntry[] = [];
  const bySite = (siteId: string) =>
    GUARDS.filter((x) => x.homeSiteId === siteId && x.manager === OFFICER.name);
  const place = (siteId: string, plan: string[]) => {
    const gs = bySite(siteId);
    const posts = postsOf(siteId);
    plan.forEach((postId, i) => {
      const guard = gs[i];
      if (guard && posts.some((p) => p.id === postId)) out.push({ guardId: guard.id, siteId, postId });
    });
  };
  place('s1', ['p1', 'p1', 'p3', 'p3']); // thiếu Bãi xe: định biên 4, có 4 lịch nhưng Bãi xe không ai
  place('s2', ['p4', 'p4', 'p5', 'p6', 'p6']);
  place('s3', ['p7']);
  place('s4', ['p8', 'p8', 'p9']);
  return out;
})();

const at = (hhmm: string) => Date.parse(`2026-12-10T${hhmm}:00+07:00`);

/** Lượt chấm đã có lúc 08:10 hôm nay. */
export const EVENTS: AttendanceEvent[] = (() => {
  const ev: AttendanceEvent[] = [];
  const add = (
    guardId: string,
    siteId: string,
    postId: string,
    time: string,
    method: AttendanceEvent['method'],
    extra: Partial<AttendanceEvent> = {},
  ) =>
    ev.push({ id: `e${ev.length + 1}`, guardId, siteId, postId, kind: 'in', method, at: at(time), ...extra });
  const r = (siteId: string) => ROSTER.filter((x) => x.siteId === siteId);
  const s1 = r('s1');
  const s2 = r('s2');
  if (s1[0]) add(s1[0].guardId, 's1', s1[0].postId, '06:52', 'face');
  if (s1[1]) add(s1[1].guardId, 's1', s1[1].postId, '06:55', 'qr', { photo: 'simulated' });
  if (s1[2])
    add(s1[2].guardId, 's1', s1[2].postId, '07:21', 'manual', {
      reason: 'Điện thoại bảo vệ hỏng thẻ QR',
      flagged: true,
    });
  if (s2[0]) add(s2[0].guardId, 's2', s2[0].postId, '06:49', 'face');
  if (s2[1]) add(s2[1].guardId, 's2', s2[1].postId, '06:58', 'face');
  if (s2[2]) add(s2[2].guardId, 's2', s2[2].postId, '07:03', 'qr', { photo: 'simulated' });
  return ev;
})();

export const ALERTS: Alert[] = [
  {
    id: 'a1',
    kind: 'post_gap',
    siteId: 's1',
    postId: 'p2',
    severity: 'bad',
    title: 'Thủng vị trí Bãi xe',
    detail: 'Ngân hàng X – CN Quận 1: chưa có người ở Bãi xe từ 07:00 (70 phút).',
    at: at('07:10'),
    status: 'open',
  },
  {
    id: 'a2',
    kind: 'post_gap',
    siteId: 's2',
    postId: 'p6',
    severity: 'warn',
    title: 'Thiếu 2 người Tuần tra',
    detail: 'KCN Tân Bình – Nhà máy A: 2/2 vị trí Tuần tra chưa chấm vào.',
    at: at('07:15'),
    status: 'open',
  },
  {
    id: 'a3',
    kind: 'missing_checkout',
    siteId: 's3',
    severity: 'warn',
    title: 'Chưa chấm ra ca đêm hôm qua',
    detail: 'Kho hàng Y – Củ Chi: lượt ra ca ngày 09/12 chưa có, cần giải trình.',
    at: at('06:30'),
    status: 'acknowledged',
  },
];

export const DISPATCHES: Dispatch[] = [];

/** Mật khẩu demo: mọi tài khoản dùng chung. */
export const DEMO_LOGIN = { username: 'quang.tm', password: 'saovang' };
export const MANUAL_USED_THIS_MONTH = 2;
