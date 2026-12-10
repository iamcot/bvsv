export type Severity = 'error' | 'warning';

/** Một vấn đề ở một dòng. Không chứa giá trị cá nhân: chỉ số dòng, cột và mô tả (an toàn để in log). */
export interface Issue {
  sheet: string;
  row: number;
  column?: string;
  severity: Severity;
  message: string;
}

export function summarize(issues: Issue[]): {
  errors: number;
  warnings: number;
  byMessage: Record<string, number>;
} {
  const byMessage: Record<string, number> = {};
  for (const i of issues)
    byMessage[`${i.severity}: ${i.message}`] = (byMessage[`${i.severity}: ${i.message}`] ?? 0) + 1;
  return {
    errors: issues.filter((i) => i.severity === 'error').length,
    warnings: issues.filter((i) => i.severity === 'warning').length,
    byMessage,
  };
}
