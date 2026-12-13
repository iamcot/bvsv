import type { PrismaClient } from '@bvsv/db';
import { fold } from './normalize.js';
import { readWorkbook } from './sheet.js';
import { text } from './normalize.js';

/**
 * Tách khách gộp (VietinBank, Indovina) thành cây Nhóm > Khách hàng > Chi nhánh > Mục tiêu.
 *
 * Trước đây khách "VTB" gộp cả hệ thống: mỗi đơn vị ký hợp đồng là một `customer_branches` có MST riêng
 * (contact.taxCode), khớp từng dòng file "Danh sách khách hàng số lượng bảo vệ". Sau khi tách, mỗi đơn vị có mục tiêu
 * hoặc hợp đồng thành một khách hàng thật: dùng lại khách đã có cùng MST, hoặc tạo mới (mã = MST; không MST thì
 * mã tạm = mã đơn vị cũ và được tô nổi trên giao diện). Dòng `customer_branches` cũ được giữ nguyên, đổi chủ sang
 * khách mới; mục tiêu và hợp đồng đi theo. Mục tiêu chưa gán chi nhánh được ghép theo tên nhóm/tên, không đoán
 * được thì vào khách "Chưa phân loại". Không xóa dòng nào. Chạy lại không tạo trùng.
 */

export const GROUP_VTB = 'VietinBank';
export const GROUP_INDOVINA = 'Indovina';
export const UNSORTED_CODE = 'CHUA-PHAN-LOAI';

/** Phần phân biệt của tên đơn vị: bỏ tên ngân hàng, "chi nhánh", dấu câu, phần trong ngoặc. */
export function unitKey(name: string): string {
  return fold(name)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/ngan hang (thuong mai co phan |tnhh )?(cong thuong viet nam|indovina)/g, ' ')
    .replace(/\b(vietinbank|vtb|chi nhanh|cn|tp|thanh pho|ho chi minh|hcm|tai)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SplitUnit {
  id: string;
  code: string;
  name: string;
  taxCode: string | null;
  contact: unknown;
  sites: number;
  contracts: number;
  /** Khách gộp đang chứa đơn vị này. */
  sourceId: string;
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
export interface PlannedCustomer {
  unit: SplitUnit;
  /** create = tạo khách mới; reuse = dùng khách đã có cùng MST; stay = đơn vị đã nằm đúng khách. */
  action: 'create' | 'reuse' | 'stay';
  code: string;
  taxCode: string | null;
  customerId: string | null;
  group: string;
  warn?: string;
}
export interface SplitPlan {
  customers: PlannedCustomer[];
  skipped: SplitUnit[];
  looseMoves: { site: SplitSite; toUnitId: string | null; how: string }[];
  groups: { customerId: string; group: string }[];
  warnings: string[];
}

const TAX = /^\d{10}(-\d{3})?$/;

export function groupOfName(name: string): string | null {
  const n = fold(name);
  if (n.includes('indovina')) return GROUP_INDOVINA;
  if (n.includes('cong thuong viet nam') || n.includes('vietinbank') || n.includes('quan ly no'))
    return GROUP_VTB;
  return null;
}

export function planSplit(input: {
  /** Khách gộp cần tách (VTB, Indovina) kèm nhóm của nó. */
  sources: { customer: SplitCustomer; group: string }[];
  units: SplitUnit[];
  looseSites: SplitSite[];
  existing: SplitCustomer[];
  /** Tên khách theo file Excel (đối chiếu). */
  excelNames?: string[];
}): SplitPlan {
  const warnings: string[] = [];
  const groupOfSource = new Map(input.sources.map((s) => [s.customer.id, s.group]));
  const sourceById = new Map(input.sources.map((s) => [s.customer.id, s.customer]));
  const takenCodes = new Set(input.existing.map((c) => c.code));
  const byTax = new Map<string, SplitCustomer>();
  for (const c of input.existing) {
    if (c.taxCode) byTax.set(c.taxCode, c);
    byTax.set(c.code, c);
  }
  const customers: PlannedCustomer[] = [];
  const skipped: SplitUnit[] = [];
  const usedTax = new Map<string, string>();
  for (const u of input.units) {
    if (u.sites === 0 && u.contracts === 0) {
      skipped.push(u);
      if (u.taxCode && !TAX.test(u.taxCode))
        warnings.push(`${u.code} ${u.name}: MST "${u.taxCode}" sai định dạng (đơn vị trống, bỏ qua)`);
      continue;
    }
    const group = groupOfSource.get(u.sourceId) ?? GROUP_VTB;
    let tax = u.taxCode && TAX.test(u.taxCode) ? u.taxCode : null;
    const notes: string[] = [];
    if (u.taxCode && !tax) notes.push(`MST "${u.taxCode}" sai định dạng, để trống`);
    if (!u.taxCode) notes.push('chưa có MST');
    if (tax && usedTax.has(tax)) {
      notes.push(`MST ${tax} trùng với ${usedTax.get(tax)}, để trống`);
      tax = null;
    }
    if (tax) usedTax.set(tax, u.code);
    const src = sourceById.get(u.sourceId);
    let action: PlannedCustomer['action'];
    let code: string;
    let customerId: string | null = null;
    const hit = tax ? byTax.get(tax) : undefined;
    if (hit && src && hit.id === src.id) {
      action = 'stay';
      code = hit.code;
      customerId = hit.id;
    } else if (hit) {
      action = 'reuse';
      code = hit.code;
      customerId = hit.id;
    } else {
      action = 'create';
      code = tax ?? u.code;
      if (takenCodes.has(code)) {
        notes.push(`mã ${code} đã dùng, đổi sang ${u.code}`);
        code = u.code;
        if (takenCodes.has(code)) code = `${u.code}-${u.id.slice(0, 4)}`;
      }
      takenCodes.add(code);
    }
    const warn = notes.filter((n) => n !== 'chưa có MST' || true).join('; ') || undefined;
    if (warn && (!tax || notes.some((n) => n !== 'chưa có MST')))
      warnings.push(`${u.code} ${u.name}: ${warn}`);
    customers.push({ unit: u, action, code, taxCode: tax, customerId, group, warn });
  }
  // Mục tiêu chưa gán chi nhánh: ghép theo tên nhóm / tên mục tiêu với tên đơn vị.
  const keys = customers.map((c) => ({ id: c.unit.id, key: unitKey(c.unit.name) })).filter((k) => k.key);
  const looseMoves: SplitPlan['looseMoves'] = [];
  for (const s of input.looseSites) {
    const cand = [s.groupName ?? '', s.name].map(unitKey).filter(Boolean);
    let hit: string | null = null;
    let how = '';
    for (const c of cand) {
      const m = keys.filter((k) =>
        /^\d+$/.test(k.key)
          ? c === k.key
          : c === k.key || c.endsWith(` ${k.key}`) || c.includes(` ${k.key} `) || c.startsWith(`${k.key} `),
      );
      if (m.length === 1) {
        hit = m[0]!.id;
        how = `tên khớp "${m[0]!.key}"`;
        break;
      }
    }
    looseMoves.push({ site: s, toUnitId: hit, how: hit ? how : 'không đoán được → Chưa phân loại' });
  }
  const groups: SplitPlan['groups'] = input.sources.map((s) => ({
    customerId: s.customer.id,
    group: s.group,
  }));
  for (const o of input.existing) {
    if (groups.some((g) => g.customerId === o.id)) continue;
    const g = groupOfName(o.name);
    if (g) groups.push({ customerId: o.id, group: g });
  }
  // Đối chiếu Excel: dòng Excel không có khách tương ứng, khách có hợp đồng/mục tiêu không có trong Excel.
  if (input.excelNames) {
    const exKeys = input.excelNames.map((n) => ({ n, k: unitKey(n) || fold(n) }));
    const unitKeys = new Set(customers.map((c) => unitKey(c.unit.name) || fold(c.unit.name)));
    for (const e of exKeys)
      if (!unitKeys.has(e.k))
        warnings.push(`Excel có "${e.n}" nhưng không thấy đơn vị cùng tên trong DB (kiểm tra tay)`);
    const exSet = new Set(exKeys.map((e) => e.k));
    for (const c of customers) {
      const k = unitKey(c.unit.name) || fold(c.unit.name);
      if (!exSet.has(k)) warnings.push(`${c.unit.code} ${c.unit.name} có dữ liệu nhưng không có trong Excel`);
    }
  }
  return { customers, skipped, looseMoves, groups, warnings };
}

/** Tên khách trong file Excel: dòng có số thứ tự ở cột A và tên ở cột B. */
export async function readExcelNames(path: string): Promise<string[]> {
  const sheets = await readWorkbook(path);
  const out: string[] = [];
  for (const sh of sheets) {
    for (const r of sh.rows.values()) {
      const stt = Number(text(r.A));
      const name = text(r.B);
      if (Number.isInteger(stt) && stt > 0 && name) out.push(name);
    }
  }
  return out;
}

const contactTax = (c: unknown): string | null => {
  const v = (c as { taxCode?: unknown } | null)?.taxCode;
  return typeof v === 'string' && v.trim() ? v.trim() : null;
};

export interface SplitResult {
  plan: SplitPlan;
  summary: string[];
  backup?: string;
}

const BACKUP_TABLES = ['customers', 'customer_branches', 'sites', 'contracts'];

/** Đọc DB, lập kế hoạch; `dryRun` false thì sao lưu 4 bảng rồi ghi trong một transaction. */
export async function splitCustomers(
  prisma: PrismaClient,
  opts: { vtbCode?: string; indovinaCode?: string; excelPath?: string; dryRun: boolean },
): Promise<SplitResult> {
  const vtb = await prisma.customer.findUnique({ where: { code: opts.vtbCode ?? 'VTB' } });
  if (!vtb) throw new Error(`Không thấy khách gộp mã ${opts.vtbCode ?? 'VTB'}`);
  const indo = await prisma.customer.findUnique({ where: { code: opts.indovinaCode ?? '0300733752' } });
  const all = await prisma.customer.findMany({ select: { id: true, code: true, name: true, taxCode: true } });
  const sources = [{ customer: vtb as SplitCustomer, group: GROUP_VTB }];
  if (indo) sources.push({ customer: indo as SplitCustomer, group: GROUP_INDOVINA });
  const branches = await prisma.customerBranch.findMany({
    where: { customerId: { in: sources.map((s) => s.customer.id) } },
    orderBy: { code: 'asc' },
    include: { _count: { select: { sites: true, contracts: true } } },
  });
  const units: SplitUnit[] = branches.map((b) => ({
    id: b.id,
    code: b.code,
    name: b.name,
    taxCode: contactTax(b.contact),
    contact: b.contact,
    sites: b._count.sites,
    contracts: b._count.contracts,
    sourceId: b.customerId,
  }));
  const rootTaxCustomer = all.find((c) => c.code === '0100111948');
  const looseSites = await prisma.site.findMany({
    where: {
      customerBranchId: null,
      customerId: { in: [vtb.id, ...(rootTaxCustomer ? [rootTaxCustomer.id] : [])] },
    },
    select: { id: true, code: true, name: true, groupName: true, customerId: true, customerBranchId: true },
    orderBy: { code: 'asc' },
  });
  const excelNames = opts.excelPath ? await readExcelNames(opts.excelPath) : undefined;
  const plan = planSplit({ sources, units, looseSites, existing: all, excelNames });
  const unsorted = plan.looseMoves.filter((m) => !m.toUnitId).length;
  const count = (a: PlannedCustomer['action']) => plan.customers.filter((c) => c.action === a).length;
  const summary = [
    `Khách gộp: ${sources.map((s) => `${s.customer.name} (${s.customer.code})`).join('; ')}.`,
    `Đơn vị (chi nhánh khách cũ): ${units.length}; có dữ liệu ${plan.customers.length} (tạo mới ${count('create')}, dùng khách đã có ${count('reuse')}, giữ nguyên ${count('stay')}); trống bỏ qua ${plan.skipped.length}.`,
    ...(excelNames ? [`Excel: ${excelNames.length} dòng khách.`] : []),
    `Mục tiêu chưa gán chi nhánh: ${plan.looseMoves.length} (ghép được ${plan.looseMoves.length - unsorted}, vào "Chưa phân loại" ${unsorted}).`,
    `Gán nhóm: ${[...new Set(plan.groups.map((g) => g.group))].join(', ')} (${plan.groups.length} khách + ${plan.customers.filter((c) => c.action === 'create').length} khách mới).`,
    ...plan.warnings.map((w) => `Cảnh báo: ${w}`),
  ];
  if (opts.dryRun) return { plan, summary };

  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 12);
  for (const t of BACKUP_TABLES)
    await prisma.$executeRawUnsafe(`CREATE TABLE \`bak_${stamp}_${t}\` AS SELECT * FROM \`${t}\``);
  summary.push(`Đã sao lưu ${BACKUP_TABLES.join(', ')} → bak_${stamp}_*`);

  await prisma.$transaction(
    async (tx) => {
      const groupId = async (name: string) =>
        (await tx.customerGroup.findUnique({ where: { name } }))?.id ??
        (await tx.customerGroup.create({ data: { name } })).id;
      const customerOfUnit = new Map<string, string>();
      for (const c of plan.customers) {
        const gid = await groupId(c.group);
        let id = c.customerId;
        if (!id) {
          id = (
            await tx.customer.create({
              data: {
                code: c.code,
                taxCode: c.taxCode,
                name: c.unit.name,
                contact: (c.unit.contact ?? undefined) as never,
                groupId: gid,
              },
            })
          ).id;
        } else await tx.customer.update({ where: { id }, data: { groupId: gid } });
        customerOfUnit.set(c.unit.id, id);
        if (c.action !== 'stay') {
          await tx.customerBranch.update({ where: { id: c.unit.id }, data: { customerId: id } });
          await tx.site.updateMany({ where: { customerBranchId: c.unit.id }, data: { customerId: id } });
          await tx.contract.updateMany({ where: { customerBranchId: c.unit.id }, data: { customerId: id } });
        }
      }
      const rest: string[] = [];
      for (const m of plan.looseMoves) {
        const cid = m.toUnitId ? customerOfUnit.get(m.toUnitId) : undefined;
        if (m.toUnitId && cid)
          await tx.site.update({
            where: { id: m.site.id },
            data: { customerId: cid, customerBranchId: m.toUnitId },
          });
        else rest.push(m.site.id);
      }
      if (rest.length) {
        const bin =
          (await tx.customer.findUnique({ where: { code: UNSORTED_CODE } })) ??
          (await tx.customer.create({
            data: { code: UNSORTED_CODE, name: 'Chưa phân loại', groupId: await groupId(GROUP_VTB) },
          }));
        await tx.site.updateMany({
          where: { id: { in: rest } },
          data: { customerId: bin.id, customerBranchId: null },
        });
      }
      for (const g of plan.groups) {
        await tx.customer.update({ where: { id: g.customerId }, data: { groupId: await groupId(g.group) } });
      }
    },
    { timeout: 120_000 },
  );
  return { plan, summary, backup: stamp };
}
