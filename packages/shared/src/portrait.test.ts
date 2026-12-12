import { describe, expect, it } from 'vitest';
import { cropRect } from './portrait.js';

describe('cropRect 3x4', () => {
  it('ảnh ngang 1280x720: lấy giữa, cao đủ', () => {
    const r = cropRect(1280, 720);
    expect(r.sh).toBeCloseTo(720);
    expect(r.sw / r.sh).toBeCloseTo(0.75);
    expect(r.sx).toBeCloseTo((1280 - r.sw) / 2);
  });
  it('ảnh dọc 600x1200: rộng đủ', () => {
    const r = cropRect(600, 1200);
    expect(r.sw).toBeCloseTo(600);
    expect(r.sh).toBeCloseTo(800);
    expect(r.sy).toBeCloseTo(200);
  });
  it('phóng to giữ tỉ lệ và kẹp trong ảnh', () => {
    const r = cropRect(1280, 720, 2, 0, 1);
    expect(r.sw / r.sh).toBeCloseTo(0.75);
    expect(r.sx).toBe(0);
    expect(r.sy + r.sh).toBeCloseTo(720);
  });
});
