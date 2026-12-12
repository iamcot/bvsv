/** Luật nhận diện khuôn mặt (thuần): kiểm tra chất lượng ảnh đăng ký, so khớp cosine, vùng quyết định. */
import { z } from 'zod';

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
export type EnrollAngle = 'front' | 'left' | 'right' | 'up' | 'down';

export function enrollmentProblems(faces: readonly DetectedFace[], angle: EnrollAngle = 'front'): string[] {
  const front = angle === 'front';
  const main = faces[0];
  if (!main) return ['Không thấy khuôn mặt trong ảnh. Chụp lại, chính diện và đủ sáng.'];
  const out: string[] = [];
  const second = faces[1];
  if (second && second.score >= 0.6 && second.quality.faceRatio >= main.quality.faceRatio * 0.5)
    out.push('Trong ảnh có nhiều hơn một người. Chỉ chụp một người.');
  const q = main.quality;
  if (main.score < (front ? 0.6 : 0.5)) out.push('Khuôn mặt chưa rõ. Chụp lại, không đội mũ che mặt.');
  if (q.faceRatio < 0.3) out.push('Mặt quá nhỏ. Đưa máy lại gần hơn.');
  if (q.blur < 40) out.push('Ảnh bị mờ. Giữ chắc máy và chụp lại.');
  if (q.brightness < 70) out.push('Thiếu sáng. Chụp nơi sáng hơn.');
  if (q.brightness > 205) out.push('Quá sáng hoặc ngược sáng. Đổi chỗ đứng.');
  // Ảnh nhiều góc (quét 5 góc): cho phép quay ngang, kiểm tra góc do trình duyệt lo.
  if (Math.abs(q.yaw) > (front ? 0.3 : 1.2)) out.push('Mặt đang nghiêng. Nhìn thẳng vào máy.');
  if (Math.abs(q.roll) > 20) out.push('Đầu đang nghiêng. Giữ máy thẳng.');
  return out;
}

/** Hai người đứng đầu cách nhau dưới mức này thì không tự chọn sẵn (coi như vùng xám). */
export const FACE_AMBIGUITY_MARGIN = 0.05;

export type FaceIdentifyResult = 'match' | 'gray' | 'none';

export interface RankedFace {
  employeeId: string;
  score: number;
}

/**
 * Nhận diện 1:N: từ điểm của từng người trong mục tiêu, quyết định chọn sẵn một người (`match`),
 * hiện top 3 để cán bộ chọn (`gray`) hoặc quay về chọn tay (`none`).
 * `match` cần: người đầu >= accept và hơn người thứ hai ít nhất `FACE_AMBIGUITY_MARGIN`.
 */
export function identifyOutcome(
  ranked: readonly RankedFace[],
  t: { accept: number; gray: number } = FACE_THRESHOLDS,
): { result: FaceIdentifyResult; top: RankedFace[] } {
  const sorted = [...ranked].sort((a, b) => b.score - a.score);
  const [best, second] = sorted;
  if (!best || best.score < t.gray) return { result: 'none', top: [] };
  const clear = best.score >= t.accept && (!second || best.score - second.score >= FACE_AMBIGUITY_MARGIN);
  return { result: clear ? 'match' : 'gray', top: sorted.filter((r) => r.score >= t.gray).slice(0, 3) };
}

/** Chính sách khi chấm mặt không đạt. `flag` = ghi nhận, gắn cờ chờ duyệt; `block` = từ chối lượt chấm. */
export const FACE_POLICY_KEY = 'face.policy';
export const facePolicySchema = z.object({
  mismatch: z.enum(['flag', 'block']).default('flag'),
  gray: z.enum(['flag', 'block']).default('flag'),
  unverified: z.enum(['flag', 'block']).default('flag'),
  /** Nhận diện 1:N: điểm từ mức này (và người đứng đầu rõ ràng, trong pool mục tiêu) thì tự chấm luôn, không cần xác nhận. */
  /** Cách đăng ký khuôn mặt trên điện thoại: `photo` = chụp ảnh 3x4 từng tấm; `guided` = quay mặt theo vòng tròn lấy 5 góc. */
  enrollMode: z.enum(['photo', 'guided']).default('photo'),
  autoScore: z.number().min(0.3).max(1).default(0.6),
});
export type FacePolicy = z.infer<typeof facePolicySchema>;
export const DEFAULT_FACE_POLICY: FacePolicy = {
  mismatch: 'flag',
  gray: 'flag',
  unverified: 'flag',
  enrollMode: 'photo',
  autoScore: 0.6,
};

/** Cờ chấm mặt cần quản lý hậu kiểm. */
export const FACE_REVIEW_FLAGS = ['face_mismatch', 'face_gray', 'face_unverified'] as const;
