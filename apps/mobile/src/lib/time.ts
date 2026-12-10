/** Giờ hiển thị theo Asia/Ho_Chi_Minh (UTC+7, không DST), không phụ thuộc múi giờ thiết bị. */
const VN_OFFSET_MS = 7 * 3600_000;
const pad = (n: number) => String(n).padStart(2, '0');

export function vnParts(ms: number) {
  const d = new Date(ms + VN_OFFSET_MS);
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    mi: d.getUTCMinutes(),
    dow: d.getUTCDay(),
  };
}

export function fmtTime(ms: number): string {
  const p = vnParts(ms);
  return `${pad(p.h)}:${pad(p.mi)}`;
}

export function fmtDate(ms: number): string {
  const p = vnParts(ms);
  return `${pad(p.d)}/${pad(p.mo)}/${p.y}`;
}

export function fmtMin(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

const DOW = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
export const fmtWeekday = (ms: number) => DOW[vnParts(ms).dow] ?? '';

/** Phút trong ngày (giờ VN). */
export function minuteOfDay(ms: number): number {
  const p = vnParts(ms);
  return p.h * 60 + p.mi;
}

/** Đổi thời lượng ms thành "2g 05'" / "12'". */
export function fmtDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}g ${pad(m)}'` : `${m}'`;
}
