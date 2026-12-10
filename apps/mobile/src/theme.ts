/** Tone vàng + kính/HUD, nền tối (mặc định cho app, theo docs/06 §6.2). */
export const c = {
  ink: '#14110A',
  ink2: '#1B1710',
  accent: '#E8B423',
  accent600: '#C9971A',
  accent700: '#8F6A0E',
  accentHi: '#FFE08A',
  text: '#F6EFD9',
  textDim: '#B8AB84',
  textMute: '#7C7152',
  glass: 'rgba(255,255,255,0.06)',
  glassStrong: 'rgba(255,255,255,0.10)',
  border: 'rgba(232,180,35,0.28)',
  borderSoft: 'rgba(255,255,255,0.10)',
  ok: '#4ADE80',
  warn: '#F5A524',
  bad: '#F87171',
  idle: '#8A8470',
} as const;

export const font = {
  sans: 'Be Vietnam Pro, system-ui, sans-serif',
  mono: 'JetBrains Mono, Menlo, ui-monospace, monospace',
} as const;

export const radius = 4;
