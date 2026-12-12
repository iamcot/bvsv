'use client';

import { AntdRegistry } from '@ant-design/nextjs-registry';
import { App, ConfigProvider } from 'antd';
import viVN from 'antd/locale/vi_VN';
import dayjs from 'dayjs';
import 'dayjs/locale/vi';
import { useEffect, useState, type ReactNode } from 'react';
import { antdTheme } from '../../lib/antd-theme';

dayjs.locale('vi');

/** Bọc các trang antd: theo class `.dark` của <html> (nút đổi giao diện sẵn có). */
export function AntdProvider({ children }: { children: ReactNode }) {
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
    <AntdRegistry>
      <ConfigProvider locale={viVN} theme={antdTheme(dark)}>
        <App>{children}</App>
      </ConfigProvider>
    </AntdRegistry>
  );
}
