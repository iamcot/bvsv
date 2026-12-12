import { BadRequestException, Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { ContractsService, type ContractInput } from './contracts.service.js';

/** Cột của file nhập: mỗi dòng Excel là một dòng dịch vụ; các dòng cùng "Số hợp đồng" gộp thành một hợp đồng. */
export const IMPORT_COLUMNS = [
  'Số hợp đồng',
  'Mã khách hàng',
  'Mã chi nhánh khách (nếu ký riêng)',
  'Mã chi nhánh Sao Vàng',
  'Ngày ký (dd/mm/yyyy)',
  'Từ ngày (dd/mm/yyyy)',
  'Đến ngày (dd/mm/yyyy)',
  'VAT %',
  'Mã mục tiêu',
  'Vị trí',
  'Mã loại dịch vụ',
  'Mã ca (nếu có)',
  'Số lượng',
  'Đơn giá/tháng (chưa VAT)',
] as const;

const MAX_ROWS = 2000;

export interface ImportContractResult {
  number: string;
  lines: number;
  ok: boolean;
  id?: string;
  errors: string[];
}

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('result' in v) return cellText(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return String(v.text);
  }
  return String(v).trim();
}

/** dd/mm/yyyy hoặc yyyy-mm-dd hoặc ô ngày của Excel → yyyy-mm-dd; null nếu sai. */
export function parseDate(raw: ExcelJS.CellValue): string | null {
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  const s = cellText(raw);
  let m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  let y: number, mo: number, d: number;
  if (m) [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const num = (raw: ExcelJS.CellValue): number | null => {
  const s = cellText(raw)
    .replace(/\s/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

@Injectable()
export class ContractImportService {
  constructor(private readonly contracts: ContractsService) {}
  private get db() {
    return getPrisma();
  }

  async template(): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Hợp đồng');
    ws.addRow([...IMPORT_COLUMNS]).font = { bold: true };
    ws.addRow([
      'HD-001/2026',
      'KH001',
      '',
      'CN8',
      '01/01/2026',
      '01/01/2026',
      '31/12/2026',
      8,
      'MT001',
      'Bảo vệ cổng',
      '24H',
      '',
      2,
      10000000,
    ]);
    IMPORT_COLUMNS.forEach((c, i) => (ws.getColumn(i + 1).width = Math.max(14, c.length + 2)));
    const note = wb.addWorksheet('Hướng dẫn');
    for (const l of [
      'Mỗi dòng là một dòng dịch vụ. Các dòng cùng Số hợp đồng gộp thành một hợp đồng (thông tin chung lấy từ dòng đầu).',
      'Mã khách hàng, mã mục tiêu, mã chi nhánh Sao Vàng, mã loại dịch vụ, mã ca phải có sẵn trong hệ thống.',
      'Hợp đồng nhập xong ở trạng thái Hiệu lực. Vị trí gác và ca được gắn sau ở màn hình hợp đồng nếu cần sinh định biên.',
      'Giá trị là tiền một tháng chưa VAT. Hợp đồng đã tồn tại (trùng số) bị báo lỗi và không ghi.',
    ])
      note.addRow([l]);
    note.getColumn(1).width = 120;
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  /** Đọc file, kiểm tra từng hợp đồng; `commit` mới ghi (mỗi hợp đồng một giao dịch riêng, hợp đồng lỗi bị bỏ qua). */
  async run(
    a: AuthContext,
    buf: Buffer,
    commit: boolean,
    ip?: string,
  ): Promise<{ commit: boolean; contracts: ImportContractResult[] }> {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    } catch {
      throw new BadRequestException('Không đọc được file .xlsx');
    }
    const ws = wb.worksheets[0];
    if (!ws) throw new BadRequestException('File không có trang tính');
    const rows: { n: number; c: ExcelJS.CellValue[] }[] = [];
    ws.eachRow((row, n) => {
      if (n === 1) return;
      const vals = IMPORT_COLUMNS.map((_, i) => row.getCell(i + 1).value);
      if (vals.every((v) => cellText(v) === '')) return;
      rows.push({ n, c: vals });
    });
    if (!rows.length) throw new BadRequestException('File không có dòng dữ liệu');
    if (rows.length > MAX_ROWS) throw new BadRequestException(`Tối đa ${MAX_ROWS} dòng mỗi lần nhập`);

    const groups = new Map<string, typeof rows>();
    for (const r of rows) {
      const k = cellText(r.c[0]);
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    const out: ImportContractResult[] = [];
    for (const [number, list] of groups) {
      const errors: string[] = [];
      const first = list[0]!;
      const err = (n: number, m: string) => errors.push(`Dòng ${n}: ${m}`);
      if (!number) err(first.n, 'thiếu số hợp đồng');
      const customerCode = cellText(first.c[1]);
      const customer = customerCode
        ? await this.db.customer.findUnique({ where: { code: customerCode } })
        : null;
      if (!customer) err(first.n, `không có khách hàng mã "${customerCode}"`);
      const branchCode = cellText(first.c[2]);
      const branch =
        branchCode && customer
          ? await this.db.customerBranch.findFirst({ where: { code: branchCode, customerId: customer.id } })
          : null;
      if (branchCode && !branch) err(first.n, `không có chi nhánh khách mã "${branchCode}" của khách này`);
      const unitCode = cellText(first.c[3]);
      const unit = unitCode
        ? await this.db.orgUnit.findFirst({ where: { code: unitCode, kind: 'branch' } })
        : null;
      if (!unit) err(first.n, `không có chi nhánh Sao Vàng mã "${unitCode}"`);
      else if (!a.scope.unitIds.has(unit.id)) err(first.n, 'chi nhánh Sao Vàng ngoài phạm vi quản lý');
      const signed = cellText(first.c[4]) ? parseDate(first.c[4]!) : null;
      if (cellText(first.c[4]) && !signed) err(first.n, 'ngày ký sai định dạng');
      const start = parseDate(first.c[5]!);
      const end = parseDate(first.c[6]!);
      if (!start) err(first.n, 'từ ngày sai hoặc thiếu');
      if (!end) err(first.n, 'đến ngày sai hoặc thiếu');
      if (start && end && end < start) err(first.n, 'ngày hết hạn trước ngày bắt đầu');
      const vat = cellText(first.c[7]) ? num(first.c[7]!) : 8;
      if (vat == null || vat < 0 || vat > 100) err(first.n, 'VAT không hợp lệ');

      const lines: NonNullable<ContractInput['lines']> = [];
      for (const r of list) {
        const siteCode = cellText(r.c[8]);
        const site = siteCode ? await this.db.site.findUnique({ where: { code: siteCode } }) : null;
        if (!site) err(r.n, `không có mục tiêu mã "${siteCode}"`);
        const svcCode = cellText(r.c[10]);
        const svc = svcCode ? await this.db.serviceType.findUnique({ where: { code: svcCode } }) : null;
        if (!svc) err(r.n, `không có loại dịch vụ mã "${svcCode}"`);
        const shiftCode = cellText(r.c[11]);
        const shift = shiftCode
          ? await this.db.shiftTemplate.findUnique({ where: { code: shiftCode } })
          : null;
        if (shiftCode && !shift) err(r.n, `không có ca mã "${shiftCode}"`);
        const qty = num(r.c[12]!);
        const price = num(r.c[13]!);
        if (qty == null || !Number.isInteger(qty) || qty < 1) err(r.n, 'số lượng phải là số nguyên từ 1');
        if (price == null || price < 0 || !Number.isInteger(price)) err(r.n, 'đơn giá phải là số nguyên VND');
        const position = cellText(r.c[9]);
        if (!position) err(r.n, 'thiếu vị trí');
        if (site && svc && qty != null && price != null && position)
          lines.push({
            siteId: site.id,
            positionName: position,
            serviceTypeId: svc.id,
            shiftTemplateId: shift?.id ?? null,
            quantity: qty,
            unitPrice: price,
          });
      }
      const res: ImportContractResult = { number, lines: list.length, ok: errors.length === 0, errors };
      if (commit && errors.length === 0 && customer && unit && start && end) {
        try {
          const created = await this.contracts.create(
            a,
            {
              number,
              customerId: customer.id,
              customerBranchId: branch?.id ?? null,
              orgUnitId: unit.id,
              status: 'active',
              signedOn: signed,
              startDate: start,
              endDate: end,
              vatPercent: vat ?? 8,
              lines,
            },
            ip,
          );
          res.id = created.id;
        } catch (e) {
          res.ok = false;
          res.errors.push((e as { message?: string }).message ?? 'Không ghi được');
        }
      }
      out.push(res);
    }
    return { commit, contracts: out };
  }
}
