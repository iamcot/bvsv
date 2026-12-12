import { theme, type ThemeConfig } from 'antd';

/** Giao diện antd mặc định: nền trắng, xanh #1677ff, bo 6px; không kính mờ, không HUD (quyết định 12/12/2026). */
const base = {
  colorPrimary: '#1677ff',
  borderRadius: 6,
  fontFamily: "'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
};

export function antdTheme(dark: boolean): ThemeConfig {
  return {
    algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
    token: base,
    // Tiêu đề bảng nền trắng (cùng màu thẻ), chỉ ngăn bằng đường kẻ, để không lẫn với nền trang xám.
    components: {
      Table: {
        headerBg: dark ? '#141414' : '#ffffff',
        headerSplitColor: 'transparent',
        headerSortActiveBg: dark ? '#1d1d1d' : '#fafafa',
        headerSortHoverBg: dark ? '#1d1d1d' : '#fafafa',
      },
    },
  };
}
