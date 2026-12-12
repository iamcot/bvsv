// Mã bản dựng của máy chủ đang chạy; trang đang mở so với mã này để báo "Có bản mới". Không cache.
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(
    { build: process.env.NEXT_PUBLIC_BUILD_ID ?? '' },
    { headers: { 'cache-control': 'no-store' } },
  );
}
