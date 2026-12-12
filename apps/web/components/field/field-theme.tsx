'use client';

import { ConfigProvider, theme } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';

/** Theme antd cho khu cán bộ: vàng Sao Vàng, chữ đen trên nút vàng, bo tròn, ô nhập cao 48px (vùng chạm lớn). */
export function FieldTheme({ children }: { children: ReactNode }) {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    const sync = () => setDark(el.classList.contains('dark'));
    sync();
    const ob = new MutationObserver(sync);
    ob.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => ob.disconnect();
  }, []);
  return (
    <ConfigProvider
      theme={{
        algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: '#f5b700',
          colorInfo: '#b98100',
          colorLink: dark ? '#ffd54a' : '#8a5f00',
          colorTextLightSolid: '#17130a',
          colorBgContainer: dark ? '#16140e' : '#ffffff',
          colorBgLayout: dark ? '#0b0a07' : '#faf7ee',
          colorBorder: dark ? '#3a3420' : '#e0d6b8',
          borderRadius: 14,
          controlHeight: 48,
        },
      }}
    >
      {children}
    </ConfigProvider>
  );
}
