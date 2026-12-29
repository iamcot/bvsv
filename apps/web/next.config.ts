import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NextConfig } from 'next';

// Next chỉ đọc .env trong apps/web; .env của dự án nằm ở thư mục gốc. Nạp thêm để API_INTERNAL_URL luôn đúng
// (rewrites được cố định lúc `next build`). Cổng mặc định 4100, khác API của Sugami (4000) trên cùng iMac.
const rootEnv = resolve(process.cwd(), '../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// Mã bản dựng: dùng cho nút "Có bản mới" (so mã đã nạp trong trang với mã của máy chủ đang chạy).
function buildId(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return String(Date.now());
  }
}
const BUILD_ID = process.env.BUILD_ID ?? buildId();

const nextConfig: NextConfig = {
  generateBuildId: async () => BUILD_ID,
  env: { NEXT_PUBLIC_BUILD_ID: BUILD_ID },
  transpilePackages: ['@bvsv/shared', '@bvsv/ui'],
  serverExternalPackages: ['@bvsv/importer', '@bvsv/db', 'exceljs'],
  // Next chỉ chuyển tiếp 10 MB đầu của thân yêu cầu; nới theo giới hạn file PDF (MAX_PDF_UPLOAD_BYTES = 30 MB).
  experimental: { proxyClientMaxBodySize: '31mb' },
  // Cùng origin: trình duyệt gọi /api/*, Next chuyển tiếp sang NestJS để cookie phiên luôn first-party.
  async rewrites() {
    const api = process.env.API_INTERNAL_URL ?? 'http://localhost:4100';
    return [{ source: '/api/:path*', destination: `${api}/api/:path*` }];
  },
};

export default nextConfig;
