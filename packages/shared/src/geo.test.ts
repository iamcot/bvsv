import { describe, expect, it } from 'vitest';
import { distanceMeters } from './geo.js';

describe('distanceMeters', () => {
  it('is zero for the same point', () =>
    expect(distanceMeters({ lat: 10.78, lng: 106.7 }, { lat: 10.78, lng: 106.7 })).toBe(0));
  it('≈111 m per 0.001° latitude', () => {
    const d = distanceMeters({ lat: 10.78, lng: 106.7 }, { lat: 10.781, lng: 106.7 });
    expect(d).toBeGreaterThan(110);
    expect(d).toBeLessThan(112);
  });
  it('Hà Nội – TP.HCM ≈ 1.15 km x 1000', () => {
    const d = distanceMeters({ lat: 21.0285, lng: 105.8542 }, { lat: 10.8231, lng: 106.6297 });
    expect(d / 1000).toBeGreaterThan(1100);
    expect(d / 1000).toBeLessThan(1200);
  });
});
