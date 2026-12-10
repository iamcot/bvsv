import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@bvsv/shared', '@bvsv/ui'],
  serverExternalPackages: ['@bvsv/importer', '@bvsv/db', 'exceljs'],
  // Cùng origin: trình duyệt gọi /api/*, Next chuyển tiếp sang NestJS để cookie phiên luôn first-party.
  async rewrites() {
    const api = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
    return [{ source: '/api/:path*', destination: `${api}/api/:path*` }];
  },
};

export default nextConfig;
