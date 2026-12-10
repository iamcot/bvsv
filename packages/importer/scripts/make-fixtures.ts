/** Sinh file xlsx GIẢ cùng bố cục với file thật, dùng cho test/demo. Toàn bộ dữ liệu là bịa. */
import ExcelJS from 'exceljs';
import { mkdirSync } from 'node:fs';

export async function makeEmployeeFile(path: string): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('DSNV');
  ws.addRow(['DANH SÁCH GIẢ']);
  ws.addRow([
    'STT',
    'CÔNG TY',
    'CÁN BỘ NGHIỆP VỤ',
    'CHI NHÁNH',
    'PHÒNG GIAO DỊCH',
    'CCCD',
    'Ngày cấp',
    'Nơi cấp',
    'HỌ VÀ TÊN',
    'GIỚI TÍNH',
    'NĂM SINH',
    'SỐ ĐT',
    'ĐỊA CHỈ THƯỜNG TRÚ MỚI',
    'NGÀY VÀO',
    'CHỨNG CHỈ',
    'CCNV',
    'PCCC',
    'CCHT',
    'CHỨC VỤ',
  ]);
  const rows: unknown[][] = [
    [
      1,
      'Cty Giả',
      'Cán Bộ Một - CN1',
      'Chi nhánh A',
      'PGD 1',
      '001200000001',
      '01/01/2021',
      'Cục QLHC',
      'Nguyễn Văn Giả',
      'Nam',
      '15/03/1990',
      '0900000001',
      '1 Đường Giả, Quận X',
      '01/02/2024',
      'CC A',
      'x',
      '',
      '',
      'Nhân viên',
    ],
    [
      2,
      'Cty Giả',
      'Cán Bộ Một - CN1',
      'Chi nhánh A',
      'PGD 1',
      '001200000002',
      '02/01/2021',
      'Cục QLHC',
      'Trần Thị Mẫu',
      'Nữ',
      '03/1992',
      '900000002',
      '2 Đường Giả',
      '15/02/2024',
      '',
      '',
      '',
      '',
      'Ca trưởng',
    ],
    [
      3,
      'Cty Giả',
      'Cán Bộ Hai - CN2',
      'Chi nhánh B',
      'PGD 2',
      '001200000003',
      '',
      '',
      'Lê Văn Thử',
      'Nam',
      '45000',
      '0900000003 0900000004',
      '',
      '',
      '',
      '',
      '',
      '',
      'Đội trưởng',
    ],
    [
      4,
      'Cty Giả',
      'Cán Bộ Hai - CN2',
      'Chi nhánh B',
      'PGD 2',
      '',
      '',
      '',
      'Thiếu CCCD',
      'Nam',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      'Nhân viên',
    ],
    [
      5,
      'Cty Giả',
      'Cán Bộ Hai - CN2',
      'Chi nhánh B',
      'PGD 2',
      '001200000003',
      '',
      '',
      'Trùng CCCD',
      'Nam',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      'Nhân viên',
    ],
    [
      6,
      'Cty Giả',
      'Cán Bộ Hai - CN2',
      'Chi nhánh B',
      'PGD 2',
      '12345',
      '',
      '',
      'CCCD ngắn',
      'Nam',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      'Nhân viên',
    ],
  ];
  rows.forEach((r) => ws.addRow(r));
  const sys = wb.addWorksheet('Tổng hợp');
  sys.addRow(['BẢNG TỔNG HỢP GIẢ']);
  sys.addRow(['Stt', 'Hệ thống', 'CBNV', 'Chi nhánh', 'Số lượng quân', 'Ghi chú']);
  sys.addRow([1, 'Ngân hàng Giả', 'Cán Bộ Một - CN1', 'Chi nhánh A', 2]);
  sys.addRow([2, 'Ngân hàng Giả', 'Cán Bộ Hai - CN2', 'Chi nhánh B', 1]);
  sys.addRow(['TỔNG CỘNG', '', '', '', 3]);
  await wb.xlsx.writeFile(path);
}

export async function makeCustomerFile(path: string): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet');
  for (let i = 1; i <= 7; i++) ws.addRow([i === 1 ? 'DANH SÁCH KHÁCH HÀNG GIẢ' : '']);
  ws.addRow([
    'STT',
    'Khách hàng',
    '',
    '',
    '',
    'S/L vị trí',
    'S/L bảo vệ',
    '',
    'Cán bộ nghiệp vụ (Quản lý)',
    'Ghi chú',
  ]);
  ws.addRow([1, 'Ngân hàng Giả A', '', '', '', 5, 12, '', 'Cán Bộ Một', '']);
  ws.addRow([2, 'Công ty Giả B', '', '', '', 2, -2, '', 'Cán Bộ Hai', 'số âm để thử']);
  ws.addRow([3, 'Tòa nhà Giả C', '', '', '', 1, '', '', '', '']);
  ws.addRow(['', 'Tổng cộng', '', '', '', 8, 10]);
  await wb.xlsx.writeFile(path);
}

if (process.argv[1]?.endsWith('make-fixtures.ts')) {
  mkdirSync('fixtures', { recursive: true });
  await makeEmployeeFile('fixtures/employees.fake.xlsx');
  await makeCustomerFile('fixtures/customers.fake.xlsx');
  console.log('Đã sinh fixtures/*.fake.xlsx');
}
