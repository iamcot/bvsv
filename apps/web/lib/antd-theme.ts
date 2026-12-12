import { theme, type ThemeConfig } from 'antd';

/** Giao diện antd: nền trắng + xanh tím than, tương phản rõ, không kính mờ (quyết định 12/12/2026). */
const base = {
  colorPrimary: '#1e3a8a',
  colorInfo: '#1e3a8a',
  colorLink: '#1e3a8a',
  borderRadius: 6,
  fontFamily: "'Be Vietnam Pro', system-ui, sans-serif",
};

export function antdTheme(dark: boolean): ThemeConfig {
  return dark
    ? {
        algorithm: theme.darkAlgorithm,
        token: { ...base, colorPrimary: '#6d8bff', colorInfo: '#6d8bff', colorLink: '#8fa8ff' },
      }
    : {
        algorithm: theme.defaultAlgorithm,
        token: { ...base, colorBgLayout: '#f4f6fb', colorText: '#0f172a', colorBorder: '#c3cbe0' },
        components: { Table: { headerBg: '#e8edf8', headerColor: '#0f172a' } },
      };
}
