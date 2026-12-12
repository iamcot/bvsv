/** Luật nhận diện khuôn mặt (thuần): kiểm tra chất lượng ảnh đăng ký, so khớp cosine, vùng quyết định. */

export interface FaceQuality {
  faceRatio: number;
  blur: number;
  brightness: number;
  yaw: number;
  roll: number;
}

export interface DetectedFace {
  bbox: number[];
  score: number;
  embedding: number[];
  quality: FaceQuality;
}

/** Ngưỡng ban đầu cho buffalo_s (cosine); phải chỉnh lại bằng dữ liệu thật trên điện thoại (xem docs). */
export const FACE_THRESHOLDS = { accept: 0.45, gray: 0.3 } as const;
export const FACE_MAX_SAMPLES = 5;

export type FaceVerdict = 'match' | 'gray' | 'mismatch';

export function cosine(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as number;
    const y = b[i] as number;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Điểm của một người = điểm cao nhất trong các mẫu đã đăng ký. */
export function bestScore(probe: readonly number[], samples: readonly (readonly number[])[]): number {
  return samples.reduce((m, s) => Math.max(m, cosine(probe, s)), -1);
}

export function verdictOf(score: number, t: { accept: number; gray: number } = FACE_THRESHOLDS): FaceVerdict {
  return score >= t.accept ? 'match' : score >= t.gray ? 'gray' : 'mismatch';
}

/**
 * Ảnh dùng để đăng ký: đúng một khuôn mặt chính, đủ lớn, nét, đủ sáng, nhìn thẳng.
 * Trả danh sách lỗi (tiếng Việt, để hiện cho cán bộ); rỗng = đạt.
 */
export function enrollmentProblems(faces: readonly DetectedFace[]): string[] {
  const main = faces[0];
  if (!main) return ['Không thấy khuôn mặt trong ảnh. Chụp lại, chính diện và đủ sáng.'];
  const out: string[] = [];
  const second = faces[1];
  if (second && second.score >= 0.6 && second.quality.faceRatio >= main.quality.faceRatio * 0.5)
    out.push('Trong ảnh có nhiều hơn một người. Chỉ chụp một người.');
  const q = main.quality;
  if (main.score < 0.6) out.push('Khuôn mặt chưa rõ. Chụp lại chính diện, không đội mũ che mặt.');
  if (q.faceRatio < 0.3) out.push('Mặt quá nhỏ. Đưa máy lại gần hơn.');
  if (q.blur < 40) out.push('Ảnh bị mờ. Giữ chắc máy và chụp lại.');
  if (q.brightness < 70) out.push('Thiếu sáng. Chụp nơi sáng hơn.');
  if (q.brightness > 205) out.push('Quá sáng hoặc ngược sáng. Đổi chỗ đứng.');
  if (Math.abs(q.yaw) > 0.3) out.push('Mặt đang nghiêng. Nhìn thẳng vào máy.');
  if (Math.abs(q.roll) > 20) out.push('Đầu đang nghiêng. Giữ máy thẳng.');
  return out;
}
