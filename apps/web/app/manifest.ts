import type { MetadataRoute } from 'next';

/** PWA: cài lên màn hình chính để nhận thông báo đẩy (bắt buộc trên iPhone). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Chấm công Sao Vàng',
    short_name: 'Sao Vàng',
    description: 'Điểm danh, cảnh báo và quản trị chấm công bảo vệ Sao Vàng',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f7f3e8',
    theme_color: '#1c1708',
    lang: 'vi',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
