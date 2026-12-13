import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeCustomerFile, makeEmployeeFile } from '../scripts/make-fixtures.js';
import { parseCustomers } from './customers.js';
import { parseEmployees, siteCode, splitOfficer } from './employees.js';
import { buildNvbvTemplate } from './nvbv-template.js';
import { matchCustomer } from './nvbv-match.js';
import { parseNvbv } from './nvbv.js';
import { parseCccd, parseDateVN, parsePhone } from './normalize.js';
import { readWorkbook } from './sheet.js';

const dir = mkdtempSync(join(tmpdir(), 'bvsv-imp-'));
const emp = join(dir, 'e.xlsx');
const cus = join(dir, 'c.xlsx');
beforeAll(async () => {
  await makeEmployeeFile(emp);
  await makeCustomerFile(cus);
});

describe('normalizers', () => {
  it('dates', () => {
    expect(parseDateVN('15/03/1990').value).toBe('1990-03-15');
    expect(parseDateVN('03/1992').warning).toBeTruthy();
    expect(parseDateVN('45000').value).toBe('2023-03-15');
    expect(parseDateVN('31/02/2020').error).toBeTruthy();
  });
  it('cccd', () => {
    expect(parseCccd('001 200 000 001').value).toBe('001200000001');
    expect(parseCccd('123456789').error).toMatch(/CMND/);
    expect(parseCccd('').error).toBeTruthy();
  });
  it('phone', () => {
    expect(parsePhone('900000002').value).toBe('0900000002');
    expect(parsePhone('0900000003 0900000004').value).toBe('0900000003');
    expect(parsePhone('12').error).toBeTruthy();
  });
  it('officer and site code', () => {
    expect(splitOfficer('Ten A - CN1')).toEqual({ name: 'Ten A', branch: 'cn1' });
    expect(siteCode('Chi nhánh A', 'PGD 1')).toBe('chi-nhanh-a-pgd-1');
  });
});

describe('employee file', () => {
  it('parses valid rows and flags bad ones without leaking values', async () => {
    const { rows, issues } = parseEmployees(await readWorkbook(emp));
    expect(rows).toHaveLength(3);
    expect(rows[0]?.fullName).toBe('Nguyễn Văn Giả');
    expect(rows[2]?.dob).toBe('2023-03-15');
    expect(issues.filter((i) => i.severity === 'error').map((i) => i.row)).toEqual([6, 7, 8]);
    expect(JSON.stringify(issues)).not.toMatch(/0012000000/);
  });
});

describe('customer file', () => {
  it('reads customers, stops at total row, flags negative', async () => {
    const { rows, issues } = parseCustomers(await readWorkbook(cus));
    expect(rows.map((r) => r.name)).toEqual(['Ngân hàng Giả A', 'Công ty Giả B', 'Tòa nhà Giả C']);
    expect(rows[1]?.plannedGuards).toBeUndefined();
    expect(issues.some((i) => i.message.includes('âm'))).toBe(true);
  });
});

describe('nvbv template', () => {
  it('template parses back into two fake employees, and odd values are handled', async () => {
    const { writeFile } = await import('node:fs/promises');
    const tpl = join(dir, 'nvbv.xlsx');
    await writeFile(tpl, await buildNvbvTemplate());
    const { rows, issues } = parseNvbv(await readWorkbook(tpl));
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      cccd: '001200000001',
      groupName: 'Chi nhánh A',
      siteName: 'Trụ sở chi nhánh',
      officer: 'Cán Bộ Giả',
      education: '12/12',
      startDate: '2024-02-01',
    });
    expect(rows[0]?.certificates).toEqual({ ccnv: 'CÓ', pccc: 'CÓ' });
  });

  it('reports row errors: 11-digit cccd padded, duplicates skipped, 9-digit rejected', async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('NVBV');
    ws.addRow(['TIÊU ĐỀ']);
    ws.addRow([
      'Stt',
      'CBNV',
      'Khu vực',
      'Mục tiêu',
      'Họ và tên',
      'Ngày sinh',
      'CMND/CCCD',
      'Số điện thoại',
      'Ngày vào làm',
    ]);
    ws.addRow([1, 'CB', 'KV', 'MT', 'Giả Một', '01/02/1980 ', '01200000001', '900000001', "10'2023"]);
    ws.addRow([2, 'CB', 'KV', 'MT2', 'Giả Hai', 'Thời vụ', '001200000001', '', '']);
    ws.addRow([3, 'CB', 'KV', 'MT', 'Giả Ba', '', '123456789', '', '']);
    ws.addRow([4, 'CB', 'KV', 'MT', 'Giả Tư', '', '', '', '']);
    const f = join(dir, 'odd.xlsx');
    await wb.xlsx.writeFile(f);
    const { rows, issues } = parseNvbv(await readWorkbook(f));
    expect(rows.map((r) => r.cccd)).toEqual(['001200000001']);
    expect(rows[0]?.startDate).toBe('2023-10-01');
    expect(issues.map((i) => `${i.row}:${i.severity}`)).toEqual(
      expect.arrayContaining(['3:warning', '4:warning', '5:error', '6:error']),
    );
    expect(JSON.stringify(issues)).not.toMatch(/0012000000|123456789/);
  });
});

describe('nvbv customers and officers', () => {
  const customers = [
    { id: '1', code: 'a', name: 'Ngân hàng Giả Bình Dương' },
    { id: '2', code: 'b', name: 'Ngân hàng Giả Đồng Nai', shortName: 'CN Đồng Nai' },
    { id: '3', code: 'c', name: 'Ngân hàng Giả Đắk Lắk' },
  ];
  it('matches area to an existing customer without creating one', () => {
    expect(matchCustomer('Bình Dương', customers).customer?.id).toBe('1');
    expect(matchCustomer('CHI NHÁNH ĐỒNG NAI', customers).customer?.id).toBe('2');
    expect(matchCustomer('Ngân hàng', customers).error).toMatch(/nhiều/);
    expect(matchCustomer('Cà Mau', customers).error).toMatch(/không khớp/);
  });

  it('reads sheet CBNV as officer profiles and warns about officers not listed', async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const a = wb.addWorksheet('NVBV');
    a.addRow(['TIÊU ĐỀ']);
    a.addRow(['Stt', 'CBNV', 'Khu vực', 'Mục tiêu', 'Họ và tên', 'CMND/CCCD', 'ĐỊA CHỈ MỚI']);
    a.addRow([1, 'Cán Bộ  Giả', 'KV', 'MT', 'Giả Một', '001200000001', '1 Đường Giả']);
    a.addRow([2, 'ĐT Không Có', 'KV', 'MT', 'Giả Hai', '001200000002', '']);
    const b = wb.addWorksheet('CBNV');
    b.addRow([]);
    b.addRow(['STT', 'HỌ TÊN', 'NĂM SINH', 'SỐ CCCD', 'Cấp ngày:', 'NƠI CẤP', 'SỐ ĐT', 'ĐỊA CHỈ', 'CHỨC VỤ']);
    b.addRow([
      1,
      'Cán Bộ Giả',
      1974,
      '001200000099',
      ' 07/08/2022',
      'Tại : Cục Giả',
      '0900000099',
      'x',
      'Cán bộ nghiệp vụ',
    ]);
    const f = join(dir, 'cb.xlsx');
    await wb.xlsx.writeFile(f);
    const { rows, officerRows, issues } = parseNvbv(await readWorkbook(f));
    expect(rows).toHaveLength(2);
    expect(rows[0]?.address).toBeUndefined();
    expect(rows[0]?.officer).toBe('Cán Bộ Giả');
    expect(officerRows).toHaveLength(1);
    expect(officerRows[0]).toMatchObject({
      cccd: '001200000099',
      cccdIssuedAt: '2022-08-07',
      cccdIssuedPlace: 'Cục Giả',
      title: 'Cán bộ nghiệp vụ',
    });
    expect(officerRows[0]?.dob).toBeUndefined();
    expect(officerRows[0]?.address).toBeUndefined();
    expect(issues.some((i) => i.column === 'CBNV' && i.message.includes('không có trong sheet CBNV'))).toBe(
      true,
    );
  });
});
