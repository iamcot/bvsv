'use client';

/** Tiếng báo khi quét mặt (WebAudio, không cần file). iOS chỉ cho phát sau thao tác chạm: gọi `primeBeep()` lúc mở màn quét. */
let ctx: AudioContext | null = null;

export function primeBeep(): void {
  try {
    // iOS 16.4+: coi là âm phát media nên vẫn kêu khi gạt công tắc im lặng.
    const as = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (as) as.type = 'playback';
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state !== 'running') void ctx.resume();
  } catch {
    /* không có âm thanh */
  }
}

// iOS chỉ cho mở âm thanh trong lúc chạm. Mở khoá ở lần chạm đầu tiên và mỗi khi quay lại ứng dụng.
if (typeof window !== 'undefined') {
  const unlock = () => {
    primeBeep();
    if (ctx) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      g.gain.value = 0.0001;
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.01);
    }
  };
  for (const ev of ['touchend', 'pointerdown', 'click'])
    window.addEventListener(ev, unlock, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && ctx && ctx.state !== 'running') void ctx.resume();
  });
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
