import { describe, expect, it } from 'vitest';
import { KPI_CRITERIA, kpiRating, scoreKpi } from './kpi-score.js';

const full = {
  sites: 10,
  staffingRate: 1,
  onTimeRate: 1,
  incidents: 0,
  complaints: 0,
  inspectionAvg: 100,
  margin: 0.2,
  certificateRate: 1,
};

describe('scoreKpi', () => {
  it('weights add up to 100', () => {
    expect(KPI_CRITERIA.reduce((s, c) => s + c.weight, 0)).toBe(100);
  });
  it('gives 100 for a perfect branch', () => {
    const r = scoreKpi(full);
    expect(r).toMatchObject({ score: 100, coverage: 100, rating: 'excellent' });
  });
  it('scales each criterion', () => {
    const r = scoreKpi({ ...full, staffingRate: 0.5, incidents: 5, margin: 0.075, inspectionAvg: 80 });
    const p = Object.fromEntries(r.items.map((x) => [x.key, x.points]));
    expect(p).toMatchObject({ staffing: 10, incidents: 7.5, margin: 5, inspection: 12 });
    expect(r.score).toBe(74.5);
  });
  it('drops criteria without data and rescales', () => {
    const r = scoreKpi({ ...full, margin: null, inspectionAvg: null, certificateRate: null });
    expect(r.coverage).toBe(65);
    expect(r.score).toBe(100);
    expect(
      scoreKpi({
        ...full,
        staffingRate: null,
        onTimeRate: null,
        incidents: null,
        complaints: null,
        inspectionAvg: null,
        margin: null,
        certificateRate: null,
      }).score,
    ).toBeNull();
  });
  it('does not rate a branch with too little data, and low staffing caps it at poor', () => {
    // CN9 trong ảnh: vắng quân, 3 chỉ tiêu chưa có dữ liệu, các chỉ tiêu còn lại đạt tối đa.
    const cn9 = scoreKpi({
      ...full,
      staffingRate: 0,
      onTimeRate: null,
      inspectionAvg: null,
      margin: null,
    });
    expect(cn9.coverage).toBe(60);
    expect(cn9.gated).toBe(true);
    expect(cn9.rating).toBe('poor');
    // Đủ quân số nhưng thiếu quá nhiều dữ liệu: chỉ hiện điểm tạm.
    const thin = scoreKpi({ ...full, onTimeRate: null, inspectionAvg: null, margin: null });
    expect(thin.coverage).toBe(60);
    expect(thin.rating).toBeNull();
    expect(thin.ratingLabel).toBe('Chưa đủ dữ liệu');
    expect(scoreKpi({ ...full, staffingRate: 0.79 }).rating).toBe('poor');
    expect(scoreKpi({ ...full, staffingRate: 0.8 }).rating).toBe('excellent');
  });
  it('rates by threshold', () => {
    expect([95, 90, 85, 80, 70, 65, 64.9].map(kpiRating)).toEqual([
      'excellent',
      'excellent',
      'good',
      'good',
      'pass',
      'pass',
      'poor',
    ]);
  });
  it('clamps incidents per site at zero', () => {
    const r = scoreKpi({ ...full, incidents: 50 });
    expect(r.items.find((x) => x.key === 'incidents')?.points).toBe(0);
  });
});
