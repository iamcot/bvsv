import ExcelJS from 'exceljs';

export interface ProfileRow {
  cccd: string;
  account: string | null;
  bankName: string | null;
  bankBranch: string | null;
  channelCode: string | null;
  unitCode: string | null;
}

const clean = (v: unknown): string => {
  if (v == null) return '';
  if (typeof v === 'object') {
    const o = v as { text?: unknown; result?: unknown; richText?: { text: string }[] };
    if (o.richText)
      return o.richText
        .map((t) => t.text)
        .join('')
        .trim();
    if (o.text != null) return String(o.text).trim();
    if (o.result != null) return String(o.result).trim();
    return '';
  }
  return String(v).trim();
};
const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Đọc hồ sơ chi trả từ bảng lương của kế toán. Bảng chia thành nhiều đoạn theo mục tiêu, mỗi đoạn có dòng tiêu đề riêng,
 * nên mỗi lần gặp dòng có ô "CCCD" thì cập nhật lại vị trí cột: CCCD, "TK <ngân hàng>" (số tài khoản; tên ngân hàng lấy ở tiêu đề),
 * "CN NGÂN HÀNG" (ngân hàng khác nếu có), "ĐƠN VỊ CHI" (nếu có). Kênh chi (CK1–CK5, TM) là ô bất kỳ trong dòng có đúng giá trị đó.
 */
export async function parsePayProfileSheet(buf: Buffer): Promise<ProfileRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws =
    wb.getWorksheet('Bảng lương') ?? wb.worksheets.find((w) => w.state !== 'hidden') ?? wb.worksheets[0];
  if (!ws) return [];
  let cols: { cccd: number; account: number; branch: number; unit: number; bank: string } | null = null;
  const out: ProfileRow[] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: true }, (c, n) => {
      cells[n] = clean(c.value);
    });
    const header = cells.findIndex((c) => c !== undefined && norm(c) === 'cccd');
    if (header > 0) {
      const find = (f: (s: string) => boolean) => cells.findIndex((c) => c !== undefined && f(norm(c)));
      const acc = find((s) => /^tk\b/.test(s));
      cols = {
        cccd: header,
        account: acc,
        branch: find((s) => s === 'cn ngan hang'),
        unit: find((s) => s === 'don vi chi'),
        bank: acc > 0 ? (cells[acc] ?? '').replace(/^\s*tk\s*/i, '').trim() : '',
      };
      return;
    }
    if (!cols) return;
    const cccd = (cells[cols.cccd] ?? '').replace(/\D/g, '');
    if (!/^\d{9,12}$/.test(cccd)) return;
    const accRaw = cols.account > 0 ? (cells[cols.account] ?? '') : '';
    const account = accRaw.replace(/\D/g, '') || null;
    const branch = cols.branch > 0 ? (cells[cols.branch] ?? '') : '';
    const channel = cells.find((c) => c !== undefined && /^(ck\s?\d|tm)$/i.test(c.trim()));
    out.push({
      cccd,
      account,
      bankName: account ? branch || cols.bank || null : null,
      bankBranch: null,
      channelCode: channel ? channel.replace(/\s/g, '').toUpperCase() : null,
      unitCode: cols.unit > 0 ? (cells[cols.unit] ?? '').trim() || null : null,
    });
  });
  return out;
}
