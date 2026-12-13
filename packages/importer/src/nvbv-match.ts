import { fold } from './normalize.js';

export interface CustomerRef {
  id: string;
  code: string;
  name: string;
  shortName?: string | null;
}

/** "Trụ sở", "Trụ sở chi nhánh", "TSCN" cùng là một mục tiêu. */
export function nvbvSiteKey(name: string): string {
  const f = fold(name);
  return ['tscn', 'tru so', 'tru so chi nhanh', 'tru so cn'].includes(f) ? 'tru so' : f;
}

/** Bỏ tiền tố hay gặp để "Chi nhánh Đông Sài Gòn" so được với "Đông Sài Gòn". */
const bare = (s: string) => fold(s).replace(/^(chi nhanh|cn|khu vuc|kv)\s+/, '');

/**
 * Khu vực trong file là khách hàng đã có: khớp đúng tên/tên ngắn/mã trước, sau đó khớp "chứa nhau"
 * nếu chỉ có đúng một khách. Không tạo khách mới.
 */
export function matchCustomer(
  area: string,
  customers: CustomerRef[],
): { customer?: CustomerRef; error?: string } {
  const a = bare(area);
  if (!a) return { error: 'thiếu Khu vực' };
  const names = (c: CustomerRef) => [c.name, c.shortName ?? '', c.code].filter(Boolean).map(bare);
  const exact = customers.filter((c) => names(c).includes(a));
  if (exact.length === 1) return { customer: exact[0] };
  if (exact.length > 1) return { error: 'Khu vực khớp nhiều khách hàng' };
  const part = customers.filter((c) =>
    names(c).some((n) => n.includes(a) || (n.length >= 4 && a.includes(n))),
  );
  if (part.length === 1) return { customer: part[0] };
  return { error: part.length > 1 ? 'Khu vực khớp nhiều khách hàng' : 'Khu vực không khớp khách hàng nào' };
}
