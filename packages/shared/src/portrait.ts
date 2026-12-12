/** Cắt ảnh chân dung tỉ lệ 3x4 (rộng x cao) để chụp ảnh thẻ / đăng ký khuôn mặt. */

export const PORTRAIT_RATIO = 3 / 4;
export const PORTRAIT_OUT = { w: 600, h: 800 } as const;

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Vùng cắt 3:4 trong ảnh nguồn.
 * - `zoom` >= 1: 1 = vùng 3:4 lớn nhất vừa ảnh; lớn hơn = phóng to (vùng nhỏ lại).
 * - `cx`, `cy` (0..1): tâm vùng cắt theo tỉ lệ ảnh; được kẹp để vùng cắt luôn nằm trong ảnh.
 */
export function cropRect(srcW: number, srcH: number, zoom = 1, cx = 0.5, cy = 0.5): CropRect {
  const z = Math.max(1, Math.min(zoom, 4));
  let sw = Math.min(srcW, srcH * PORTRAIT_RATIO);
  let sh = sw / PORTRAIT_RATIO;
  sw /= z;
  sh /= z;
  const sx = Math.min(Math.max(cx * srcW - sw / 2, 0), srcW - sw);
  const sy = Math.min(Math.max(cy * srcH - sh / 2, 0), srcH - sh);
  return { sx, sy, sw, sh };
}
