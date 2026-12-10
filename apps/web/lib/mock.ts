/**
 * Dữ liệu giả cho giao diện khi API chưa sẵn sàng. Toàn bộ là dữ liệu bịa.
 * Khi nối API thật (P1-06/07/09), thay các hàm get* ở cuối file bằng gọi API.
 */

export type OrgKind = 'company' | 'region' | 'branch';
export type OrgNode = {
  id: string;
  kind: OrgKind;
  code: string;
  name: string;
  children: OrgNode[];
};

const branch = (code: string, name: string): OrgNode => ({
  id: code,
  kind: 'branch',
  code,
  name: `Chi nhánh ${name}`,
  children: [],
});

export const ORG_TREE: OrgNode = {
  id: 'SV',
  kind: 'company',
  code: 'SV',
  name: 'Công ty Bảo vệ Sao Vàng',
  children: [
    {
      id: 'MB',
      kind: 'region',
      code: 'MB',
      name: 'VP đại diện miền Bắc',
      children: [branch('HN', 'Hà Nội'), branch('HP', 'Hải Phòng'), branch('QN', 'Quảng Ninh')],
    },
    {
      id: 'MT',
      kind: 'region',
      code: 'MT',
      name: 'VP đại diện miền Trung',
      children: [branch('DN', 'Đà Nẵng'), branch('NA', 'Nghệ An')],
    },
    {
      id: 'MN',
      kind: 'region',
      code: 'MN',
      name: 'VP đại diện miền Nam',
      children: [branch('HCM', 'TP. Hồ Chí Minh'), branch('BD', 'Bình Dương'), branch('CT', 'Cần Thơ')],
    },
  ],
};

export function flattenOrg(node: OrgNode = ORG_TREE, parent?: OrgNode): (OrgNode & { parent?: OrgNode })[] {
  return [{ ...node, parent }, ...node.children.flatMap((c) => flattenOrg(c, node))];
}

const BRANCHES = flattenOrg().filter((n) => n.kind === 'branch');
const regionOf = (branchCode: string) =>
  flattenOrg().find((n) => n.kind === 'branch' && n.code === branchCode)?.parent;

// ---- Khách hàng & mục tiêu ----
export type MockSite = {
  id: string;
  code: string;
  name: string;
  address: string;
  branchCode: string;
  radiusM: number;
  isSingleGuard: boolean;
  plannedGuards: number;
};
export type Customer = { id: string; code: string; name: string; sites: MockSite[] };

let siteSeq = 0;
const site = (
  name: string,
  address: string,
  branchCode: string,
  guards: number,
  single = false,
): MockSite => {
  siteSeq += 1;
  return {
    id: `s${siteSeq}`,
    code: `MT${String(siteSeq).padStart(4, '0')}`,
    name,
    address,
    branchCode,
    radiusM: single ? 100 : 150,
    isSingleGuard: single,
    plannedGuards: guards,
  };
};

export const CUSTOMERS: Customer[] = [
  {
    id: 'c1',
    code: 'KH001',
    name: 'Ngân hàng Thương mại Alpha',
    sites: [
      site('Alpha – CN Hoàn Kiếm', '12 Hàng Bài, Hoàn Kiếm, Hà Nội', 'HN', 4),
      site('Alpha – CN Hải Châu', '45 Bạch Đằng, Hải Châu, Đà Nẵng', 'DN', 3),
      site('Alpha – CN Quận 1', '88 Nguyễn Huệ, Quận 1, TP.HCM', 'HCM', 5),
      site('Alpha – PGD Thủ Dầu Một', '9 Đại lộ Bình Dương, Thủ Dầu Một', 'BD', 1, true),
    ],
  },
  {
    id: 'c2',
    code: 'KH002',
    name: 'Tập đoàn Bất động sản Beta',
    sites: [
      site('Beta Tower', '100 Láng Hạ, Đống Đa, Hà Nội', 'HN', 12),
      site('Beta Riverside', '21 Lê Thánh Tông, Hải Phòng', 'HP', 6),
      site('Beta Sài Gòn Pearl', '30 Nguyễn Hữu Cảnh, Bình Thạnh, TP.HCM', 'HCM', 10),
    ],
  },
  {
    id: 'c3',
    code: 'KH003',
    name: 'Công ty Điện tử Gamma',
    sites: [
      site('Gamma – Nhà máy 1', 'KCN Quế Võ, Bắc Ninh', 'HN', 18),
      site('Gamma – Kho Hạ Long', 'KCN Cái Lân, Hạ Long', 'QN', 4),
      site('Gamma – Nhà máy Sóng Thần', 'KCN Sóng Thần, Dĩ An', 'BD', 15),
    ],
  },
  {
    id: 'c4',
    code: 'KH004',
    name: 'Bệnh viện Đa khoa Delta',
    sites: [
      site('Delta – Cơ sở chính', '5 Trần Phú, Vinh, Nghệ An', 'NA', 8),
      site('Delta – Cơ sở 2', '66 Lê Lợi, Vinh, Nghệ An', 'NA', 1, true),
    ],
  },
  {
    id: 'c5',
    code: 'KH005',
    name: 'Siêu thị Epsilon',
    sites: [
      site('Epsilon – Ninh Kiều', '1 Hòa Bình, Ninh Kiều, Cần Thơ', 'CT', 4),
      site('Epsilon – Cái Răng', '77 Quốc lộ 1A, Cái Răng, Cần Thơ', 'CT', 3),
      site('Epsilon – Sơn Trà', '20 Võ Nguyên Giáp, Sơn Trà, Đà Nẵng', 'DN', 3),
    ],
  },
];

// ---- Nhân sự ----
export type EmployeeStatus = 'active' | 'probation' | 'leave' | 'resigned';
export type Employee = {
  id: string;
  code: string; // mã NV = CCCD (che giữa)
  cccdLast4: string;
  name: string;
  phone: string;
  title: string;
  branchCode: string;
  branchName: string;
  regionName: string;
  kind: 'official' | 'seasonal';
  status: EmployeeStatus;
  face: 'none' | 'registered';
  site?: string;
};

const HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô'];
const DEM = ['Văn', 'Minh', 'Quốc', 'Đức', 'Hữu', 'Thanh', 'Xuân', 'Công'];
const TEN = [
  'An',
  'Bình',
  'Cường',
  'Dũng',
  'Hải',
  'Hùng',
  'Khánh',
  'Long',
  'Nam',
  'Phong',
  'Quân',
  'Sơn',
  'Thắng',
  'Tuấn',
  'Việt',
  'Đạt',
];
const TITLES = ['Bảo vệ', 'Bảo vệ', 'Bảo vệ', 'Bảo vệ', 'Tổ trưởng', 'Chỉ huy mục tiêu', 'Cán bộ nghiệp vụ'];

export const SITES_FOR_BRANCH = (code: string) =>
  CUSTOMERS.flatMap((c) => c.sites).filter((s) => s.branchCode === code);

export const EMPLOYEES: Employee[] = Array.from({ length: 84 }, (_, i) => {
  const b = BRANCHES[i % BRANCHES.length]!;
  const status: EmployeeStatus =
    i % 17 === 0 ? 'resigned' : i % 11 === 0 ? 'leave' : i % 9 === 0 ? 'probation' : 'active';
  const last4 = String(1000 + ((i * 7919) % 9000));
  const sites = SITES_FOR_BRANCH(b.code);
  return {
    id: `e${i + 1}`,
    code: `0${String((i % 90) + 10)}*****${last4}`,
    cccdLast4: last4,
    name: `${HO[i % HO.length]} ${DEM[(i * 3) % DEM.length]} ${TEN[(i * 5) % TEN.length]}`,
    phone: `09${String(10000000 + ((i * 7654321) % 90000000))}`,
    title: TITLES[i % TITLES.length]!,
    branchCode: b.code,
    branchName: b.name,
    regionName: b.parent?.name ?? '',
    kind: i % 8 === 0 ? 'seasonal' : 'official',
    status,
    face: i % 4 === 0 ? 'none' : 'registered',
    site: sites.length ? sites[i % sites.length]!.name : undefined,
  };
});

export const SITE_COUNT = CUSTOMERS.reduce((n, c) => n + c.sites.length, 0);

export function branchName(code: string): string {
  return BRANCHES.find((b) => b.code === code)?.name ?? code;
}
export function regionNameOfBranch(code: string): string {
  return regionOf(code)?.name ?? '';
}

export const BRANCH_OPTIONS = BRANCHES.map((b) => ({
  code: b.code,
  name: b.name,
  region: b.parent?.name ?? '',
}));

export const STATUS_LABEL: Record<EmployeeStatus, { text: string; cls: string }> = {
  active: { text: 'Đang làm', cls: 'p-ok' },
  probation: { text: 'Thử việc', cls: 'p-gold' },
  leave: { text: 'Nghỉ phép', cls: 'p-warn' },
  resigned: { text: 'Đã nghỉ', cls: 'p-idle' },
};

/** Thống kê số nhân sự / số mục tiêu cho từng nút của cây tổ chức. */
export function orgStats(node: OrgNode): { employees: number; sites: number } {
  if (node.kind === 'branch') {
    return {
      employees: EMPLOYEES.filter((e) => e.branchCode === node.code && e.status !== 'resigned').length,
      sites: SITES_FOR_BRANCH(node.code).length,
    };
  }
  return node.children.reduce(
    (acc, c) => {
      const s = orgStats(c);
      return { employees: acc.employees + s.employees, sites: acc.sites + s.sites };
    },
    { employees: 0, sites: 0 },
  );
}
