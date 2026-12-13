import type { PrismaClient } from '@bvsv/db';
import { fold } from './normalize.js';

/**
 * Tách khách hàng gộp thành cây Nhóm > Khách hàng > Chi nhánh > Mục tiêu.
 *
 * Trước đây khách "VietinBank" (VTB) gộp cả hệ thống, mỗi đơn vị ký hợp đồng là một `customer_branches` có MST
 * riêng. Sau khi tách: mỗi chi nhánh khách (có MST) thành một khách hàng thật trong nhóm "VietinBank"; mục tiêu
 * và hợp đồng đi theo; dòng `customer_branches` cũ được giữ (kèm mục tiêu và hợp đồng), chỉ đổi chủ sang khách mới.
 * Mục tiêu chưa gán chi nhánh được ghép theo tên nhóm/tên (tỉnh), không ghép được thì vào khách "Chưa phân loại".
 * Không xóa dòng nào. Chạy lại không tạo trùng (khách tìm theo MST/mã).
 */

export const GROUP_VTB = 'VietinBank';
export const GROUP_INDOVINA = 'Indovina';
export const UNSORTED_CODE = 'CHUA-PHAN-LOAI';

/** Phần phân biệt của tên đơn vị: bỏ tên ngân hàng, "chi nhánh", dấu câu. */
export function unitKey(name: string): string {
  return fold(name)
    .replace(/ngan hang (thuong mai co phan |tnhh )?(cong thuong viet nam|indovina)/g, ' ')
    .replace(/\b(vietinbank|vtb|chi nhanh|cn|tp|thanh pho|ho chi minh|hcm)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SplitBranch {
  id: string;
  code: string;
  name: string;
  taxCode: string | null;
  contact: unknown;
  sites: number;
  contracts: number;
}
export interface SplitSite {
  id: string;
  code: string;
  name: string;
  groupName: string | null;
  customerId: string;
  customerBranchId: string | null;
}
export interface SplitCustomer {
  id: string;
  code: string;
  name: string;
  taxCode: string | null;
}

export interface SplitPlan {
  /** Chi nhánh khách của VTB → khách hàng mới. */
  newCustomers: { branch: SplitBranch; code: string; taxCode: string | null; warn?: string }[];
  /** Mục tiêu chưa gán chi nhánh → chi nhánh đích (hoặc "Chưa phân loại"). */
  looseMoves: { site: SplitSite; toBranchId: string | null; how: string }[];
  groups: { customerId: string; group: string }[];
  warnings: string[];
}

const TAX = /^\d{10}(-\d{3})?$/;

export function planSplit(input: {
  vtb: SplitCustomer;
  branches: SplitBranch[];
  looseSites: SplitSite[];
  existingCodes: Set<string>;
  others: SplitCustomer[];
}): SplitPlan {
  const warnings: string[] = [];
  const taken = new Set(input.existingCodes);
  const newCustomers: SplitPlan['newCustomers'] = [];
  for (const b of input.branches) {
    let tax = b.taxCode && TAX.test(b.taxCode) ? b.taxCode : null;
    let warn: string | undefined;
    if (b.taxCode && !tax) warn = `MST "${b.taxCode}" sai định dạng, bỏ trống`;
    let code = tax ?? b.code;
    if (taken.has(code)) {
      warn = `${warn ? warn + '; ' : ''}mã/MST ${code} trùng, dùng mã ${b.code}`;
      if (tax) tax = null;
      code = b.code;
      if (taken.has(code)) code = `${b.code}-${b.id.slice(0, 4)}`;
    }
    taken.add(code);
    if (warn) warnings.push(`${b.name}: ${warn}`);
    newCustomers.push({ branch: b, code, taxCode: tax, warn });
  }
  const keys = input.branches.map((b) => ({ id: b.id, key: unitKey(b.name) }));
  const looseMoves: SplitPlan['looseMoves'] = [];
  for (const s of input.looseSites) {
    const cand = [s.groupName ?? '', s.name].map(unitKey).filter(Boolean);
    let hit: string | null = null;
    let how = '';
    for (const c of cand) {
      const m = keys.filter((k) => k.key && (c === k.key || c.endsWith(` ${k.key}`) || c.includes(` ${k.key} `)));
      if (m.length === 1) {
        hit = m[0]!.id;
        how = `tên khớp "${m[0]!.key}"`;
        break;
      }
    }
    looseMoves.push({ site: s, toBranchId: hit, how: hit ? how : 'không đoán được → Chưa phân loại' });
  }
  const groups: SplitPlan['groups'] = [{ customerId: input.vtb.id, group: GROUP_VTB }];
  for (const o of input.others) {
    const n = fold(o.name);
    if (n.includes('indovina')) groups.push({ customerId: o.id, group: GROUP_INDOVINA });
    else if (n.includes('cong thuong viet nam') || n.includes('vietinbank') || n.includes('quan ly no'))
      groups.push({ customerId: o.id, group: GROUP_VTB });
  }
  return { newCustomers, looseMoves, groups, warnings };
}

const contactTax = (c: unknown): string | null => {
  const v = (c as { taxCode?: unknown } | null)?.taxCode;
  return typeof v === 'string' && v.trim() ? v.trim() : null;
};

export interface SplitResult {
  plan: SplitPlan;
  summary: string[];
}

/** Đọc DB, lập kế hoạch; `dryRun` false thì ghi trong một transaction. Khách gốc xác định theo `vtbCode`. */
export async function splitCustomers(
  prisma: PrismaClient,
  opts: { vtbCode?: string; dryRun: boolean },
): Promise<SplitResult> {
  const vtb = await prisma.customer.findUnique({ where: { code: opts.vtbCode ?? 'VTB' } });
  if (!vtb) throw new Error(`Không thấy khách gộp mã ${opts.vtbCode ?? 'VTB'}`);
  const branches = await prisma.customerBranch.findMany({
    where: { customerId: vtb.id },
    include: { _count: { select: { sites: true, contracts: true } } },
  });
  const sites = await prisma.site.findMany({
    where: { customerBranchId: null },
    select: { id: true, code: true, name: true, groupName: true, customerId: true, customerBranchId: true },
  });
  const all = await prisma.customer.findMany({ select: { id: true, code: true, name: true, taxCode: true } });
  const others = all.filter((c) => c.id !== vtb.id);
  // Khách đã tách trước đó (chạy lại): bỏ chi nhánh đã có khách riêng cùng mã.
  const pending = branches.filter((b) => !others.some((c) => c.code === contactTax(b.contact) || c.code === b.code));
  const plan = planSplit({
    vtb,
    branches: pending.map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      taxCode: contactTax(b.contact),
      contact: b.contact,
      sites: b._count.sites,
      contracts: b._count.contracts,
    })),
    looseSites: sites.filter((s) => s.customerId === vtb.id || others.some((c) => c.id === s.customerId && c.code === '0100111948')),
    existingCodes: new Set(all.map((c) => c.code)),
    others,
  });
  const unsorted = plan.looseMoves.filter((m) => !m.toBranchId).length;
  const summary = [
    `Khách gộp ${vtb.name} (${vtb.code}): ${branches.length} chi nhánh khách, ${pending.length} cần tách thành khách mới.`,
    `Mục tiêu chưa gán chi nhánh: ${plan.looseMoves.length} (ghép được ${plan.looseMoves.length - unsorted}, vào "Chưa phân loại" ${unsorted}).`,
    `Gán nhóm: ${plan.groups.map((g) => `${g.group} ← ${all.find((c) => c.id === g.customerId)?.code}`).join(', ')}.`,
    ...plan.warnings.map((w) => `Cảnh báo: ${w}`),
  ];
  if (opts.dryRun) return { plan, summary };

  await prisma.$transaction(async (tx) => {
    const group = async (name: string) =>
      (await tx.customerGroup.findUnique({ where: { name } })) ?? (await tx.customerGroup.create({ data: { name } }));
    const vtbGroup = await group(GROUP_VTB);
    const newIdOf = new Map<string, string>(); // chi nhánh cũ → khách mới
    for (const n of plan.newCustomers) {
      const c = await tx.customer.create({
        data: {
          code: n.code,
          taxCode: n.taxCode,
          name: n.branch.name,
          contact: (n.branch.contact ?? undefined) as never,
          groupId: vtbGroup.id,
        },
      });
      newIdOf.set(n.branch.id, c.id);
      await tx.customerBranch.update({ where: { id: n.branch.id }, data: { customerId: c.id } });
      await tx.site.updateMany({ where: { customerBranchId: n.branch.id }, data: { customerId: c.id } });
      await tx.contract.updateMany({ where: { customerBranchId: n.branch.id }, data: { customerId: c.id } });
    }
    for (const m of plan.looseMoves) {
      if (m.toBranchId && newIdOf.has(m.toBranchId)) {
        await tx.site.update({
          where: { id: m.site.id },
          data: { customerId: newIdOf.get(m.toBranchId)!, customerBranchId: m.toBranchId },
        });
      }
    }
    const rest = plan.looseMoves.filter((m) => !m.toBranchId || !newIdOf.has(m.toBranchId));
    if (rest.length) {
      const bin =
        (await tx.customer.findUnique({ where: { code: UNSORTED_CODE } })) ??
        (await tx.customer.create({ data: { code: UNSORTED_CODE, name: 'Chưa phân loại', groupId: vtbGroup.id } }));
      await tx.site.updateMany({ where: { id: { in: rest.map((m) => m.site.id) } }, data: { customerId: bin.id } });
    }
    for (const g of plan.groups) {
      const gr = await group(g.group);
      await tx.customer.update({ where: { id: g.customerId }, data: { groupId: gr.id } });
    }
  });
  return { plan, summary };
}
