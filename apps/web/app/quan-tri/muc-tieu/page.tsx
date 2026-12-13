import { redirect } from 'next/navigation';

/** Trang cũ đã gộp vào cây Khách hàng (nhóm › khách › chi nhánh › mục tiêu). */
export default async function Moved({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  redirect(q ? `/quan-tri/khach-hang?q=${encodeURIComponent(q)}` : '/quan-tri/khach-hang');
}
