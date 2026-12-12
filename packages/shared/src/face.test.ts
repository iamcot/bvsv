import { describe, expect, it } from 'vitest';
import {
  bestScore,
  cosine,
  enrollmentProblems,
  facePolicySchema,
  identifyOutcome,
  verdictOf,
  type DetectedFace,
} from './face.js';

const face = (over: Partial<DetectedFace['quality']> = {}, score = 0.9): DetectedFace => ({
  bbox: [0, 0, 1, 1],
  score,
  embedding: [1, 0],
  quality: { faceRatio: 0.45, blur: 120, brightness: 130, yaw: 0.05, roll: 3, ...over },
});

describe('face rules', () => {
  it('cosine', () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosine([1, 0], [1])).toBe(0);
  });
  it('bestScore lấy mẫu giống nhất', () => {
    expect(
      bestScore(
        [1, 0],
        [
          [0, 1],
          [1, 0],
        ],
      ),
    ).toBeCloseTo(1);
    expect(bestScore([1, 0], [])).toBe(-1);
  });
  it('verdict theo ngưỡng', () => {
    expect(verdictOf(0.6)).toBe('match');
    expect(verdictOf(0.35)).toBe('gray');
    expect(verdictOf(0.1)).toBe('mismatch');
  });
  it('ảnh tốt đạt', () => expect(enrollmentProblems([face()])).toEqual([]));
  it('không có mặt / nhiều người / mờ / tối / nghiêng', () => {
    expect(enrollmentProblems([])).toHaveLength(1);
    expect(enrollmentProblems([face(), face()])).toContain(
      'Trong ảnh có nhiều hơn một người. Chỉ chụp một người.',
    );
    expect(enrollmentProblems([face({ blur: 10 })])).toContain('Ảnh bị mờ. Giữ chắc máy và chụp lại.');
    expect(enrollmentProblems([face({ brightness: 30 })])).toContain('Thiếu sáng. Chụp nơi sáng hơn.');
    expect(enrollmentProblems([face({ yaw: 0.6 })])).toContain('Mặt đang nghiêng. Nhìn thẳng vào máy.');
    expect(enrollmentProblems([face({ faceRatio: 0.1 })])).toContain('Mặt quá nhỏ. Đưa máy lại gần hơn.');
  });
  it('người thứ hai nhỏ ở xa không tính', () =>
    expect(enrollmentProblems([face(), face({ faceRatio: 0.1 })])).toEqual([]));
});

describe('1:N identify outcome', () => {
  const r = (a: number, b?: number) => [
    { employeeId: 'a', score: a },
    ...(b === undefined ? [] : [{ employeeId: 'b', score: b }]),
  ];
  it('match khi người đầu >= accept và cách người hai đủ xa', () => {
    expect(identifyOutcome(r(0.8, 0.1)).result).toBe('match');
    expect(identifyOutcome(r(0.8)).result).toBe('match');
  });
  it('hai người cùng cao, sát nhau: vùng xám để cán bộ chọn', () => {
    const o = identifyOutcome(r(0.8, 0.78));
    expect(o.result).toBe('gray');
    expect(o.top.map((x) => x.employeeId)).toEqual(['a', 'b']);
  });
  it('vùng xám và không khớp', () => {
    expect(identifyOutcome(r(0.4, 0.1)).result).toBe('gray');
    expect(identifyOutcome(r(0.2, 0.1))).toEqual({ result: 'none', top: [] });
    expect(identifyOutcome([])).toEqual({ result: 'none', top: [] });
  });
  it('chính sách mặc định chỉ gắn cờ, tự chấm từ 0,6', () => {
    expect(facePolicySchema.parse({})).toEqual({
      mismatch: 'flag',
      gray: 'flag',
      unverified: 'flag',
      enrollMode: 'photo',
      autoScore: 0.6,
    });
  });
});
