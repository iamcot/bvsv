import { createHash } from 'node:crypto';
import type { PrismaClient } from '@bvsv/db';
import { slug } from './normalize.js';
import { parseInserts, type SqlRow, type SqlTables } from './legacy-sql.js';
import { MERGES_KEY } from './site-merge.js';

/**
 * Chuyển dữ liệu hợp đồng từ DB cũ (app ASP.NET, script SQL Server) sang BVSV.
 * Bảng cũ → bảng mới: list_HangHoa → service_types; C_KhachHang → customers (gom theo ngân hàng) + customer_branches;
 * C_KhachHangMucTieu → sites; C_HopDong → contracts; C_ChiTietHopDong → contract_lines;
 * C_PhuLuc → contract_amendments + contract_lines (mỗi kỳ hiệu lực một phụ lục, giữ nguyên dòng gốc).
 * Khoản chi chuyển riêng ở legacy-costs.ts. Không chuyển: nhân sự (đã có file Excel), lịch thanh toán (chưa có bảng
 * phải thu), tài khoản, tệp đính kèm, lịch sử đăng nhập.
 * Hợp đồng đã xóa mềm (IsDelete) bị bỏ qua. Chạy lại an toàn: hợp đồng đã có (theo số) không bị ghi đè.
 */
export const LEGACY_TABLES = new Set([
  'list_HangHoa',
  'C_KhachHang',
  'C_KhachHangMucTieu',
  'C_HopDong',
  'C_ChiTietHopDong',
  'C_PhuLuc',
  'C_ThanhToan',
]);

export interface LegacyOptions {
  /** Mã đơn vị Sao Vàng phụ trách hợp đồng và mục tiêu (cũ chỉ có một đơn vị: Chi nhánh 8-9). */
  unitCode?: string;
  unitName?: string;
  /** Mã miền chứa đơn vị nếu phải tạo mới. */
  regionCode?: string;
  /** Ngày tham chiếu để quyết định hợp đồng còn hiệu lực (YYYY-MM-DD). Mặc định hôm nay. */
  today?: string;
}

export interface LegacyPlan {
  serviceTypes: { code: string; name: string; hoursPerDay: number; schedule: 'all_days' | 'workdays' }[];
  customers: { code: string; name: string }[];
  branches: {
    legacyId: number;
    customerCode: string;
    code: string;
    name: string;
    kind: 'head_office' | 'branch';
    address: string | null;
    isActive: boolean;
    /** Người đại diện, điện thoại, email, MST, tài khoản từ app cũ; chỉ ghi khi chi nhánh chưa có liên hệ. */
    contact: Record<string, string> | null;
  }[];
  sites: {
    code: string;
    legacyId: number | null;
    branchLegacyId: number;
    name: string;
    address: string | null;
    isActive: boolean;
  }[];
  contracts: PlannedContract[];
  skipped: { what: string; count: number }[];
  /** Hợp đồng có giá trị tháng (từ dòng) lệch lịch thanh toán cũ. */
  paymentMismatch: { number: string; months: number; of: number }[];
}

export interface PlannedLine {
  siteCode: string;
  positionName: string;
  serviceCode: string;
  quantity: number;
  unitPrice: number;
  fromDate: string;
  toDate: string | null;
  note: string | null;
  amendmentKey: string | null;
}

export interface PlannedContract {
  number: string;
  customerCode: string;
  branchLegacyId: number;
  signedOn: string | null;
  startDate: string;
  endDate: string;
  vatPercent: number;
  status: 'active' | 'expired';
  note: string | null;
  lines: PlannedLine[];
  amendments: {
    key: string;
    number: string;
    kind: 'extend' | 'change_quantity';
    effectiveFrom: string;
    signedOn: string | null;
    newEndDate: string | null;
    note: string | null;
  }[];
}

const str = (v: unknown): string => (v == null ? '' : String(v).trim());
const day = (v: unknown): string | null => {
  const s = str(v);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};
const nnum = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

/** "12/24 ..." → 12 giờ/ngày; "36/48" → 36; không đọc được → 8. */
export function serviceHours(name: string): number {
  const m = /(\d{1,2})\s*\/\s*(24|48)/.exec(name);
  return m ? Number(m[1]) : 8;
}
export const serviceSchedule = (name: string): 'all_days' | 'workdays' =>
  /T2\s*-\s*T6/i.test(name) ? 'workdays' : 'all_days';

const CUSTOMERS: { test: RegExp; code: string; name: string }[] = [
  { test: /indovina/i, code: 'he-thong-indovinabank', name: 'Ngân hàng TNHH Indovina' },
  {
    test: /c[ôo]ng th[ưu]ơng|vietin/i,
    code: 'he-thong-vietinbank',
    name: 'Ngân hàng TMCP Công thương Việt Nam (VietinBank)',
  },
];

/** Khách là ngân hàng, chi nhánh khách là một chi nhánh/phòng của ngân hàng đó. */
function customerOf(k: SqlRow): { code: string; name: string } {
  const text = `${str(k.shortName)} ${str(k.TenKhachHang)}`;
  const hit = CUSTOMERS.find((c) => c.test.test(text));
  if (hit) return { code: hit.code, name: hit.name };
  const name = str(k.shortName) || str(k.TenKhachHang) || `Khách ${k.IdKhachHang}`;
  return { code: `he-thong-${slug(name, 20) || k.IdKhachHang}`, name: cut(name, 191) };
}

/** Liên hệ của chi nhánh khách, cùng khóa với form khách hàng (name/phone/email) cộng MST và tài khoản. */
function legacyContact(k: SqlRow): Record<string, string> | null {
  const c: Record<string, string> = {};
  const put = (key: string, v: unknown, max: number) => {
    const s = str(v).replace(/\s+/g, ' ');
    if (s) c[key] = cut(s, max);
  };
  put('name', k.TenNguoiDaiDien, 100);
  put('phone', k.SoDienThoai, 30);
  put('email', k.Email, 100);
  put('taxCode', k.MaSoThue, 20);
  put('bankAccount', k.accountNo, 40);
  put('bankName', k.BankNa, 150);
  return Object.keys(c).length ? c : null;
}

const BANK_PREFIX = /^NG[ÂA]N H[ÀA]NG.*?VI[ỆE]T NAM\s*[-–]?\s*/i;
const branchLabel = (name: string) => {
  const s = name.replace(BANK_PREFIX, '').trim();
  return s || name;
};

export function planLegacy(t: SqlTables, opts: LegacyOptions = {}): LegacyPlan {
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const skipped = new Map<string, number>();
  const skip = (w: string) => skipped.set(w, (skipped.get(w) ?? 0) + 1);

  const goods = new Map((t.list_HangHoa ?? []).map((g) => [g.IdHangHoa as number, g]));
  const serviceTypes: LegacyPlan['serviceTypes'] = [];
  const serviceCode = new Map<number, string>();
  for (const g of goods.values()) {
    const code = cut(str(g.MaHangHoa) || `HH${g.IdHangHoa}`, 32);
    const name = cut(str(g.TenHangHoa).replace(/\s+/g, ' '), 100);
    serviceCode.set(g.IdHangHoa as number, code);
    serviceTypes.push({ code, name, hoursPerDay: serviceHours(name), schedule: serviceSchedule(name) });
  }

  const customers = new Map<string, { code: string; name: string }>();
  const branches: LegacyPlan['branches'] = [];
  const branchOf = new Map<number, (typeof branches)[number]>();
  for (const k of t.C_KhachHang ?? []) {
    const c = customerOf(k);
    customers.set(c.code, c);
    const name = cut(str(k.TenKhachHang).replace(/\s+/g, ' '), 191);
    const b = {
      legacyId: k.IdKhachHang as number,
      customerCode: c.code,
      code: cut(str(k.MaDoiTac) || `KH${k.IdKhachHang}`, 32),
      name,
      kind: /h[ôo]̣?i s[ởo]|HỘI SỞ/i.test(name) ? ('head_office' as const) : ('branch' as const),
      address: str(k.DiaChi) ? cut(str(k.DiaChi), 255) : null,
      isActive: !k.IsDetele,
      contact: legacyContact(k),
    };
    // Mã đối tác có thể trùng giữa các chi nhánh: giữ mã duy nhất trong từng khách.
    if (branches.some((x) => x.customerCode === b.customerCode && x.code === b.code))
      b.code = `KH${k.IdKhachHang}`;
    branches.push(b);
    branchOf.set(b.legacyId, b);
  }

  const sites: LegacyPlan['sites'] = [];
  const siteByLegacy = new Map<number, string>();
  const targetsOfBranch = new Map<number, string[]>();
  for (const m of t.C_KhachHangMucTieu ?? []) {
    const b = branchOf.get(m.IdKhachHang as number);
    if (!b) {
      skip('mục tiêu không có khách hàng');
      continue;
    }
    const code = `MT${m.IdMucTieu}`;
    sites.push({
      code,
      legacyId: m.IdMucTieu as number,
      branchLegacyId: b.legacyId,
      name: cut(`${str(m.TenMucTieu) || 'Mục tiêu'} - ${branchLabel(b.name)}`, 191),
      address: str(m.DiaChi) ? cut(str(m.DiaChi), 255) : null,
      isActive: !m.isLock,
    });
    siteByLegacy.set(m.IdMucTieu as number, code);
    (targetsOfBranch.get(b.legacyId) ?? targetsOfBranch.set(b.legacyId, []).get(b.legacyId)!).push(code);
  }
  /** Dòng cũ không chọn mục tiêu: dùng mục tiêu duy nhất của chi nhánh khách, nếu nhiều thì tạo mục tiêu "chưa gán". */
  const fallbackSite = (branchId: number): string => {
    const own = targetsOfBranch.get(branchId) ?? [];
    if (own.length === 1) return own[0] as string;
    const code = `MT-KH${branchId}-CHUAGAN`;
    if (!sites.some((s) => s.code === code)) {
      const b = branchOf.get(branchId)!;
      sites.push({
        code,
        legacyId: null,
        branchLegacyId: branchId,
        name: cut(`Chưa gán mục tiêu - ${branchLabel(b.name)}`, 191),
        address: null,
        isActive: true,
      });
    }
    return code;
  };

  const details = new Map<number, SqlRow[]>();
  for (const r of t.C_ChiTietHopDong ?? [])
    (
      details.get(r.IdHopDong as number) ?? details.set(r.IdHopDong as number, []).get(r.IdHopDong as number)!
    ).push(r);
  const appendix = new Map<number, SqlRow[]>();
  for (const r of t.C_PhuLuc ?? [])
    (
      appendix.get(r.IdHopDong as number) ??
      appendix.set(r.IdHopDong as number, []).get(r.IdHopDong as number)!
    ).push(r);
  const pays = new Map<number, SqlRow[]>();
  for (const r of t.C_ThanhToan ?? [])
    (pays.get(r.IdHopDong as number) ?? pays.set(r.IdHopDong as number, []).get(r.IdHopDong as number)!).push(
      r,
    );

  const contracts: PlannedContract[] = [];
  const mismatch: LegacyPlan['paymentMismatch'] = [];
  const seenNumbers = new Set<string>();
  for (const h of t.C_HopDong ?? []) {
    if (h.IsDelete) {
      skip('hợp đồng đã xóa trong app cũ');
      continue;
    }
    const number = cut(str(h.SoHopDong), 64);
    const branch = branchOf.get(h.IdKhachHang as number);
    const baseEnd = day(h.dtNgayHetHan);
    const signed = day(h.dtNgayKy);
    if (!number || !branch || !baseEnd || !signed) {
      skip('hợp đồng thiếu số/khách/ngày');
      continue;
    }
    if (seenNumbers.has(number)) {
      skip('hợp đồng trùng số');
      continue;
    }
    seenNumbers.add(number);

    const lines: PlannedLine[] = [];
    const mk = (
      r: SqlRow,
      from: string,
      to: string | null,
      key: string | null,
      quantityKey: 'SoLuong',
      priceKey: 'DonGia' | 'GiaTri',
    ): void => {
      const qty = nnum(r[quantityKey]);
      const price = nnum(r[priceKey]);
      if (!qty || price == null) {
        skip('dòng thiếu số lượng/đơn giá');
        return;
      }
      const code = serviceCode.get(r.IdHangHoa as number);
      if (!code) {
        skip('dòng không có loại dịch vụ');
        return;
      }
      const g = goods.get(r.IdHangHoa as number)!;
      const mt = r.IdMucTieu == null ? undefined : siteByLegacy.get(r.IdMucTieu as number);
      lines.push({
        siteCode: mt ?? fallbackSite(branch.legacyId),
        positionName: cut(str(g.TenHangHoa).replace(/\s+/g, ' '), 100),
        serviceCode: code,
        quantity: Math.round(qty),
        unitPrice: Math.round(price),
        fromDate: from,
        toDate: to,
        note:
          [qty < 0 ? 'Giảm quân số (phụ lục cũ)' : '', str(r.GhiChu)]
            .filter(Boolean)
            .join('; ')
            .slice(0, 255) || null,
        amendmentKey: key,
      });
    };
    for (const r of details.get(h.IdHopDong as number) ?? [])
      mk(r, signed, baseEnd, null, 'SoLuong', 'DonGia');

    // Phụ lục: mỗi kỳ hiệu lực (ngày ký → ngày hết hạn) là một phụ lục; dòng cùng kỳ cộng dồn.
    const periods = new Map<string, SqlRow[]>();
    for (const r of appendix.get(h.IdHopDong as number) ?? []) {
      const from = day(r.dtNgayKy);
      const to = day(r.dtNgayHetHan);
      if (!from || !to) {
        skip('phụ lục thiếu ngày');
        continue;
      }
      const k = `${from}|${to}`;
      (periods.get(k) ?? periods.set(k, []).get(k)!).push(r);
    }
    let end = baseEnd;
    const amendments: PlannedContract['amendments'] = [];
    const used = new Set<string>();
    for (const [k, rows] of [...periods].sort(([a], [b]) => a.localeCompare(b))) {
      const [from, to] = k.split('|') as [string, string];
      const extend = to > end;
      let num = str(rows.map((r) => str(r.SoPhuLuc)).find(Boolean)) || `PL-${from.slice(0, 7)}`;
      for (let i = 2; used.has(num); i++) num = `${num}-${i}`;
      used.add(num);
      amendments.push({
        key: k,
        number: cut(num, 64),
        kind: extend ? 'extend' : 'change_quantity',
        effectiveFrom: from,
        signedOn: from,
        newEndDate: extend ? to : null,
        note: str(rows.map((r) => str(r.NoiDung)).find(Boolean)) || null,
      });
      if (extend) end = to;
      for (const r of rows) mk(r, from, to, k, 'SoLuong', 'GiaTri');
    }

    // Đối chiếu: giá trị tháng theo dòng so với tổng lịch thanh toán cũ cùng tháng.
    const paid = new Map<string, number>();
    for (const p of pays.get(h.IdHopDong as number) ?? []) {
      const from = day(p.dtNgayThanhToanTu);
      const amt = nnum(p.SoTien);
      if (from && amt != null) paid.set(from.slice(0, 7), (paid.get(from.slice(0, 7)) ?? 0) + amt);
    }
    if (paid.size) {
      let bad = 0;
      for (const [m, amt] of paid) {
        const first = `${m}-01`;
        const value = lines
          .filter((l) => first >= l.fromDate.slice(0, 7) + '-01' && first <= (l.toDate ?? end))
          .reduce((s, l) => s + l.quantity * l.unitPrice, 0);
        if (Math.abs(value - amt) > Math.max(1000, amt * 0.001)) bad++;
      }
      if (bad) mismatch.push({ number, months: bad, of: paid.size });
    }

    const extras = [
      nnum(h.HoaHong) ? `Hoa hồng (app cũ): ${nnum(h.HoaHong)}` : '',
      nnum(h.TienKhachGui) ? `Tiền khách gửi (app cũ): ${nnum(h.TienKhachGui)}` : '',
      str(h.GhiChu),
    ].filter(Boolean);
    contracts.push({
      number,
      customerCode: branch.customerCode,
      branchLegacyId: branch.legacyId,
      signedOn: signed,
      startDate: signed,
      endDate: end,
      vatPercent: nnum(h.ThueVAT) ?? 8,
      status: end >= today ? 'active' : 'expired',
      note: extras.length ? cut(extras.join('; '), 1000) : null,
      lines,
      amendments,
    });
  }

  // Chỉ giữ mục tiêu/chi nhánh/khách mà dữ liệu chuyển sang có dùng hoặc có trong danh mục cũ (giữ danh mục đủ để dùng lại).
  return {
    serviceTypes,
    customers: [...customers.values()],
    branches,
    sites,
    contracts,
    skipped: [...skipped].map(([what, count]) => ({ what, count })),
    paymentMismatch: mismatch,
  };
}

export function planFromScript(script: string, opts: LegacyOptions = {}): LegacyPlan {
  return planLegacy(parseInserts(script, LEGACY_TABLES), opts);
}

export interface LegacyResult {
  dryRun: boolean;
  serviceTypes: number;
  customers: number;
  branches: number;
  /** Chi nhánh khách đã có nhưng chưa có liên hệ: điền từ app cũ. */
  branchContacts: number;
  sites: number;
  /** Mục tiêu cũ đã ghép vào mục tiêu từ Excel (settings legacy.siteMerges): dùng bản giữ, không tạo lại. */
  sitesMerged: number;
  contracts: { created: number; existing: number };
  lines: number;
  amendments: number;
}

const toDate = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`);

/**
 * Ghi kế hoạch vào DB. Mỗi hợp đồng một giao dịch. Danh mục (loại dịch vụ, khách, chi nhánh, mục tiêu) tìm theo mã,
 * thiếu mới tạo. `dryRun`: chỉ đọc DB và đếm số sẽ tạo/đã có, không ghi gì.
 */
export async function commitLegacy(
  prisma: PrismaClient,
  plan: LegacyPlan,
  opts: LegacyOptions & { dryRun?: boolean } = {},
): Promise<LegacyResult> {
  const dry = opts.dryRun ?? false;
  const fake = (kind: string, key: string | number) => `dry:${kind}:${key}`;
  const res: LegacyResult = {
    dryRun: dry,
    serviceTypes: 0,
    customers: 0,
    branches: 0,
    branchContacts: 0,
    sites: 0,
    sitesMerged: 0,
    contracts: { created: 0, existing: 0 },
    lines: 0,
    amendments: 0,
  };
  const unitCode = (opts.unitCode ?? 'CN8').toUpperCase();
  let unit = await prisma.orgUnit.findUnique({ where: { code: unitCode } });
  if (!unit && dry) unit = { id: fake('unit', unitCode) } as NonNullable<typeof unit>;
  if (!unit) {
    const region = await prisma.orgUnit.findUnique({ where: { code: opts.regionCode ?? 'MN' } });
    if (!region) throw new Error('Chưa có đơn vị miền (chạy pnpm db:seed trước)');
    unit = await prisma.orgUnit.create({
      data: {
        code: unitCode,
        name: opts.unitName ?? `Chi nhánh ${unitCode}`,
        kind: 'branch',
        parentId: region.id,
      },
    });
  }

  const serviceId = new Map<string, string>();
  for (const s of plan.serviceTypes) {
    const found = await prisma.serviceType.findUnique({ where: { code: s.code } });
    if (!found) res.serviceTypes++;
    serviceId.set(
      s.code,
      found?.id ?? (dry ? fake('service', s.code) : (await prisma.serviceType.create({ data: s })).id),
    );
  }

  const customerId = new Map<string, string>();
  for (const c of plan.customers) {
    const found =
      (await prisma.customer.findUnique({ where: { code: c.code } })) ??
      (await prisma.customer.findFirst({ where: { name: c.name } }));
    if (!found) res.customers++;
    customerId.set(
      c.code,
      found?.id ?? (dry ? fake('customer', c.code) : (await prisma.customer.create({ data: c })).id),
    );
  }

  const branchId = new Map<number, string>();
  for (const b of plan.branches) {
    const cid = customerId.get(b.customerCode)!;
    const found = cid.startsWith('dry:')
      ? null
      : await prisma.customerBranch.findUnique({
          where: { customerId_code: { customerId: cid, code: b.code } },
        });
    if (found && found.contact == null && b.contact) {
      res.branchContacts++;
      if (!dry) await prisma.customerBranch.update({ where: { id: found.id }, data: { contact: b.contact } });
    }
    if (!found) res.branches++;
    const data = {
      customerId: cid,
      code: b.code,
      name: b.name,
      kind: b.kind,
      address: b.address,
      isActive: b.isActive,
      contact: b.contact ?? undefined,
    };
    branchId.set(
      b.legacyId,
      found?.id ?? (dry ? fake('branch', b.legacyId) : (await prisma.customerBranch.create({ data })).id),
    );
  }

  const merges =
    ((await prisma.setting.findUnique({ where: { key: MERGES_KEY } }))?.value as Record<
      string,
      string
    > | null) ?? {};
  const siteId = new Map<string, string>();
  for (const s of plan.sites) {
    const keptCode = merges[s.code];
    const found = await prisma.site.findUnique({ where: { code: keptCode ?? s.code } });
    if (found && keptCode) res.sitesMerged++;
    const b = plan.branches.find((x) => x.legacyId === s.branchLegacyId)!;
    if (!found) res.sites++;
    const data = {
      code: s.code,
      name: s.name,
      address: s.address,
      isActive: s.isActive,
      customerId: customerId.get(b.customerCode)!,
      customerBranchId: branchId.get(b.legacyId)!,
      orgUnitId: unit.id,
    };
    siteId.set(s.code, found?.id ?? (dry ? fake('site', s.code) : (await prisma.site.create({ data })).id));
  }

  for (const c of plan.contracts) {
    if (await prisma.contract.findUnique({ where: { number: c.number }, select: { id: true } })) {
      res.contracts.existing++;
      continue;
    }
    if (dry) {
      res.contracts.created++;
      res.lines += c.lines.length;
      res.amendments += c.amendments.length;
      continue;
    }
    await prisma.$transaction(async (tx) => {
      const contract = await tx.contract.create({
        data: {
          number: c.number,
          customerId: customerId.get(c.customerCode)!,
          customerBranchId: branchId.get(c.branchLegacyId)!,
          orgUnitId: unit.id,
          status: c.status,
          signedOn: c.signedOn ? toDate(c.signedOn) : null,
          startDate: toDate(c.startDate),
          endDate: toDate(c.endDate),
          vatPercent: c.vatPercent,
          note: c.note,
        },
      });
      const amendmentId = new Map<string, string>();
      for (const a of c.amendments) {
        const row = await tx.contractAmendment.create({
          data: {
            contractId: contract.id,
            number: a.number,
            kind: a.kind,
            effectiveFrom: toDate(a.effectiveFrom),
            signedOn: a.signedOn ? toDate(a.signedOn) : null,
            newEndDate: a.newEndDate ? toDate(a.newEndDate) : null,
            note: a.note,
          },
        });
        amendmentId.set(a.key, row.id);
        res.amendments++;
      }
      for (const l of c.lines) {
        await tx.contractLine.create({
          data: {
            contractId: contract.id,
            amendmentId: l.amendmentKey ? amendmentId.get(l.amendmentKey) : null,
            siteId: siteId.get(l.siteCode)!,
            positionName: l.positionName,
            serviceTypeId: serviceId.get(l.serviceCode)!,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            fromDate: toDate(l.fromDate),
            toDate: l.toDate ? toDate(l.toDate) : null,
            note: l.note,
          },
        });
        res.lines++;
      }
    });
    res.contracts.created++;
  }
  return res;
}

/** Dấu vân tay ngắn của script để ghi vào nhật ký chạy (không lộ nội dung). */
export const scriptFingerprint = (buf: Buffer): string =>
  createHash('sha256').update(buf).digest('hex').slice(0, 12);
