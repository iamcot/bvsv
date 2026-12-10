import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeCustomerFile, makeEmployeeFile } from '../scripts/make-fixtures.js';
import { parseCustomers } from './customers.js';
import { parseEmployees, siteCode, splitOfficer } from './employees.js';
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
