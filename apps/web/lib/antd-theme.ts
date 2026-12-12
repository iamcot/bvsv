import { theme, type ThemeConfig } from 'antd';

/** Giao diện antd: nền trắng + xanh mặc định của antd (#1677ff), tương phản rõ, không kính mờ (quyết định 12/12/2026). */
const base = {
  colorPrimary: '#1677ff',
  colorInfo: '#1677ff',
  colorLink: '#1677ff',
  borderRadius: 6,
  fontFamily: "'Be Vietnam Pro', system-ui, sans-serif",
};

export function antdTheme(dark: boolean): ThemeConfig {
  return dark
    ? {
        algorithm: theme.darkAlgorithm,
        token: { ...base, colorPrimary: '#4096ff', colorInfo: '#4096ff', colorLink: '#69b1ff' },
      }
    : {
        algorithm: theme.defaultAlgorithm,
        token: { ...base, colorBgLayout: '#f4f6fb', colorText: '#0f172a', colorBorder: '#d0d7e5' },
        components: { Table: { headerBg: '#f0f5ff', headerColor: '#0f172a' } },
      };
}
