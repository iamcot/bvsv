/**
 * Đọc script SQL Server ("Generate Scripts" có dữ liệu) của app hợp đồng cũ: chỉ lấy các câu
 * `INSERT [dbo].[Bảng] ([cột], ...) VALUES (...)`, bỏ qua phần tạo bảng/ràng buộc. Không chạy SQL nào.
 */

export type SqlValue = string | number | null;
export type SqlRow = Record<string, SqlValue>;
export type SqlTables = Record<string, SqlRow[]>;

/** File xuất từ SSMS thường là UTF-16 LE có BOM; cũng nhận UTF-8. */
export function decodeScript(buf: Buffer): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.subarray(2));
    swapped.swap16();
    return swapped.toString('utf16le');
  }
  // Không BOM: đoán UTF-16 LE khi byte thứ hai của mỗi cặp hầu hết là 0.
  const probe = buf.subarray(0, Math.min(buf.length, 2000));
  let zeros = 0;
  for (let i = 1; i < probe.length; i += 2) if (probe[i] === 0) zeros++;
  if (probe.length > 10 && zeros > probe.length / 4) return buf.toString('utf16le');
  const s = buf.toString('utf8');
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

const HEAD = /INSERT\s+(?:\[?\w+\]?\.)?\[?(\w+)\]?\s*\(([^)]*)\)\s*VALUES\s*\(/giy;

/** Đọc một giá trị tại vị trí `i`; trả giá trị và vị trí ngay sau nó. */
function readValue(s: string, i: number): [SqlValue, number] {
  const rest = s.slice(i, i + 40);
  if (s[i] === "'" || (s[i] === 'N' && s[i + 1] === "'")) {
    let j = s[i] === 'N' ? i + 2 : i + 1;
    let out = '';
    for (;;) {
      const k = s.indexOf("'", j);
      if (k < 0) throw new Error('Chuỗi không đóng nháy');
      out += s.slice(j, k);
      if (s[k + 1] === "'") {
        out += "'";
        j = k + 2;
        continue;
      }
      return [out, k + 1];
    }
  }
  if (/^NULL\b/i.test(rest)) return [null, i + 4];
  if (/^CAST\s*\(/i.test(rest)) {
    const open = s.indexOf('(', i);
    const [inner, after] = readValue(s, skipWs(s, open + 1));
    // CAST(x AS Decimal(18, 2)): bỏ qua phần kiểu, kể cả ngoặc của kiểu.
    const asType = /^\s*AS\s+\w+(\s*\([^)]*\))?\s*\)/i.exec(s.slice(after, after + 80));
    if (!asType) throw new Error(`CAST không đọc được gần: ${s.slice(i, i + 60)}`);
    return [inner, after + asType[0].length];
  }
  const hex = /^0x[0-9a-f]*/i.exec(rest);
  if (hex) return [hex[0], i + hex[0].length];
  const num = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i.exec(s.slice(i, i + 64));
  if (num) return [Number(num[0]), i + num[0].length];
  throw new Error(`Giá trị không đọc được gần: ${s.slice(i, i + 60)}`);
}

function skipWs(s: string, i: number): number {
  while (i < s.length && /\s/.test(s[i] as string)) i++;
  return i;
}

/**
 * Lấy mọi câu INSERT trong script. Giá trị chuỗi có thể chứa xuống dòng, dấu phẩy, ngoặc.
 * `only`: chỉ giữ các bảng này (bỏ qua bảng khác cho nhanh và để không giữ dữ liệu không cần trong bộ nhớ).
 */
export function parseInserts(script: string, only?: ReadonlySet<string>): SqlTables {
  const out: SqlTables = {};
  const re = /INSERT\s+(?:\[?\w+\]?\.)?\[?(\w+)\]?\s*\(/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(script))) {
    HEAD.lastIndex = m.index;
    const h = HEAD.exec(script);
    if (!h) continue;
    const table = h[1] as string;
    const cols = (h[2] as string).split(',').map((c) => c.trim().replace(/^\[|\]$/g, ''));
    let i = HEAD.lastIndex;
    const values: SqlValue[] = [];
    for (;;) {
      i = skipWs(script, i);
      const [v, next] = readValue(script, i);
      values.push(v);
      i = skipWs(script, next);
      if (script[i] === ',') {
        i++;
        continue;
      }
      if (script[i] === ')') {
        i++;
        break;
      }
      throw new Error(`Câu INSERT vào ${table} sai cú pháp gần: ${script.slice(i, i + 60)}`);
    }
    re.lastIndex = i;
    if (only && !only.has(table)) continue;
    if (values.length !== cols.length)
      throw new Error(`INSERT vào ${table}: ${cols.length} cột nhưng ${values.length} giá trị`);
    const row: SqlRow = {};
    cols.forEach((c, k) => (row[c] = values[k] as SqlValue));
    (out[table] ??= []).push(row);
  }
  return out;
}
