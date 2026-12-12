'use client';

/** Tiếng báo khi quét mặt (WebAudio, không cần file). iOS chỉ cho phát sau thao tác chạm: gọi `primeBeep()` lúc mở màn quét. */
let ctx: AudioContext | null = null;

export function primeBeep(): void {
  try {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* không có âm thanh */
  }
}

function tone(freq: number, start: number, dur: number, vol = 0.25) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  const t0 = ctx.currentTime + start;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

/** ok = đã chấm xong (một tiếng cao); ask = nhận ra người, cần xác nhận (hai tiếng); err = lỗi (tiếng trầm). */
export function beep(kind: 'ok' | 'ask' | 'err'): void {
  primeBeep();
  if (kind === 'ok') tone(1175, 0, 0.14);
  else if (kind === 'ask') {
    tone(880, 0, 0.09);
    tone(880, 0.13, 0.09);
  } else tone(220, 0, 0.3, 0.3);
  try {
    navigator.vibrate?.(kind === 'err' ? [120, 60, 120] : 60);
  } catch {
    /* iOS không hỗ trợ rung */
  }
}
