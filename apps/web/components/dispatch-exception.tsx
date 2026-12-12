'use client';

import type { Unmet } from '../lib/dispatch-post';

/** Danh sách tiêu chuẩn của khách hàng mà nhân sự chưa đạt. */
export function UnmetList({ unmet }: { unmet: Unmet[] }) {
  return (
    <ul className="list-disc pl-5 text-[13px]">
      {unmet.map((u, i) => (
        <li key={i}>
          <b>{u.label}</b>: {u.detail}
        </li>
      ))}
    </ul>
  );
}

/** Nhãn nhỏ cho bảng: số tiêu chuẩn chưa đạt của lệnh (đã qua do cảnh báo hoặc ngoại lệ). */
export function UnmetBadge({ unmet, exceptionReason }: { unmet?: Unmet[]; exceptionReason?: string | null }) {
  if (!unmet?.length) return null;
  return (
    <span
      className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800"
      title={
        unmet.map((u) => `${u.label}: ${u.detail}`).join('\n') +
        (exceptionReason ? `\nNgoại lệ: ${exceptionReason}` : '')
      }
    >
      {exceptionReason ? 'Ngoại lệ' : 'Chưa đạt tiêu chuẩn'} ({unmet.length})
    </span>
  );
}
