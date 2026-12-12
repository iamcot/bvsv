import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { AntdProvider } from '../components/hop-dong/antd-provider';
import { UpdateBanner } from '../components/update-banner';

export const metadata: Metadata = {
  title: 'Sao Vàng FB',
  description: 'Hệ thống chấm công bảo vệ Sao Vàng',
  applicationName: 'Sao Vàng',
  appleWebApp: { capable: true, title: 'Sao Vàng', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
};

// Không tự phóng to khi chạm ô nhập (iOS); vẫn cho người dùng chụm để phóng to bằng tay trên iOS.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#1677ff',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('bvsv-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}",
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
        />
      </head>
      <body>
        <UpdateBanner />
        <AntdProvider>{children}</AntdProvider>
      </body>
    </html>
  );
}
