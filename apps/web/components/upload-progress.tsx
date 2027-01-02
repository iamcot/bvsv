'use client';

/**
 * Thanh tiến độ tải file. `fraction` null = không đang tải. Khi gửi xong (>= 1) mà máy chủ chưa trả lời
 * thì hiện "Đang xử lý" để người dùng biết không bị treo.
 */
export function UploadProgress({ fraction, label }: { fraction: number | null; label?: string }) {
  if (fraction === null) return null;
  const pct = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  const processing = pct >= 100;
  return (
    <div role="status" aria-live="polite" className="w-full max-w-sm text-xs">
      <div className="mb-1 flex justify-between">
        <span>{processing ? 'Đã gửi xong, máy chủ đang xử lý…' : `${label ?? 'Đang tải lên'}…`}</span>
        <span>{processing ? '' : `${pct}%`}</span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={processing ? undefined : pct}
        className="h-2 overflow-hidden rounded-full bg-black/10"
      >
        <div
          className={`h-full rounded-full bg-amber-500 transition-[width] ${processing ? 'animate-pulse' : ''}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
