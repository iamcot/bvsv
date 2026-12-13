import ExcelJS from 'exceljs';
import { NVBV_HEADERS } from './nvbv.js';

/** File mẫu nvbv (sheet NVBV, tiêu đề ở dòng 2, hai dòng ví dụ GIẢ). Trả về nội dung xlsx. */
export async function buildNvbvTemplate(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('NVBV');
  ws.addRow(['DANH SÁCH NHÂN VIÊN BẢO VỆ - MẪU NHẬP (xóa 2 dòng ví dụ, giữ nguyên dòng tiêu đề)']);
  ws.addRow(NVBV_HEADERS).font = { bold: true };
  const blank = (n: number): (string | number)[] => Array.from({ length: n }, () => '');
  const sample = (stt: number, name: string, cccd: string, site: string) => {
    const r = blank(NVBV_HEADERS.length);
    const set = (h: string, v: string | number) => (r[NVBV_HEADERS.indexOf(h)] = v);
    set('Stt', stt);
    set('CBNV', 'Cán Bộ Giả');
    set('Khu vực', 'Chi nhánh A');
    set('Mục tiêu', site);
    set('Họ và tên', name);
    set('Ngày sinh', '15/03/1990');
    set('CMND/CCCD', cccd);
    set('Cấp ngày', '01/01/2021');
    set('Nơi cấp', 'Cục Cảnh sát QLHC về TTXH');
    set('ĐỊA CHỈ MỚI', '1 Đường Giả, Phường X, TP.HCM');
    set('Số điện thoại', '0900000001');
    set('Chức vụ', 'Nhân viên');
    set('CCNV', 'CÓ');
    set('PCCC', 'CÓ');
    set('Bằng cấp/ Trình độ', '12/12');
    set('Ngày vào làm', '01/02/2024');
    return r;
  };
  ws.addRow(sample(1, 'Nguyễn Văn Giả', '001200000001', 'Trụ sở chi nhánh'));
  ws.addRow(sample(2, 'Trần Thị Mẫu', '001200000002', 'PGD Số 1'));
  // CCCD là chữ để không mất số 0 đầu.
  ws.getColumn(NVBV_HEADERS.indexOf('CMND/CCCD') + 1).numFmt = '@';
  ws.columns.forEach((col) => (col.width = 18));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
