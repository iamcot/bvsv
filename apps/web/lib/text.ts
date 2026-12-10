/** Bỏ dấu tiếng Việt để tìm không dấu (đ/Đ cần xử lý riêng). */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}

export function matches(haystack: string, query: string): boolean {
  const q = fold(query.trim());
  return q === '' || fold(haystack).includes(q);
}
