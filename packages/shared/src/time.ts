/** Đưa các tiện ích thời gian ca vào đây (P1-08). Múi giờ nghiệp vụ cố định. */
export const BUSINESS_TIMEZONE = 'Asia/Ho_Chi_Minh';

/** Ngày công (YYYY-MM-DD) theo giờ Việt Nam của một thời điểm UTC. */
export function workDateOf(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TIMEZONE, dateStyle: 'short' }).format(at);
}
