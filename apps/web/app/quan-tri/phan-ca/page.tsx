import { redirect } from 'next/navigation';

/** Trang Phân ca cũ đã gộp vào Lịch trực; giữ đường dẫn để liên kết và dấu trang cũ vẫn chạy. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const q = await searchParams;
  redirect(q.site ? `/quan-tri/lich-truc?site=${encodeURIComponent(q.site)}` : '/quan-tri/lich-truc');
}
