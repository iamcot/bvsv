/**
 * Giá trị ô `datetime-local` (hiểu là giờ Việt Nam) → ISO UTC. Chịu được các dạng trình duyệt trả về
 * (`YYYY-MM-DDTHH:mm`, có thêm giây hoặc phần nghìn giây trên iOS). Trả null nếu không đọc được.
 */
export function vnLocalToIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  const t = Date.UTC(y, mo - 1, d, h - 7, mi);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}
