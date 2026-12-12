'use client';

import { addDays, monthRange, todayVN, validRange } from '../../lib/report';

/** Chọn khoảng ngày cho báo cáo, kèm lối tắt "7 ngày qua" và "tháng này". */
export function RangeBar({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}) {
  const ok = validRange(from, to);
  return (
    <div className="glass mb-3 flex flex-wrap items-end gap-3 p-3">
      <label className="text-[13px]">
        Từ ngày
        <input
          type="date"
          className="input mt-1"
          value={from}
          onChange={(e) => onChange(e.target.value, to)}
        />
      </label>
      <label className="text-[13px]">
        Đến ngày
        <input
          type="date"
          className="input mt-1"
          value={to}
          onChange={(e) => onChange(from, e.target.value)}
        />
      </label>
      <button className="btn" onClick={() => onChange(addDays(todayVN(), -6), todayVN())}>
        7 ngày qua
      </button>
      <button
        className="btn"
        onClick={() => {
          const [a, b] = monthRange(todayVN().slice(0, 7));
          onChange(a, b);
        }}
      >
        Tháng này
      </button>
      {!ok ? <span className="text-xs text-red-700">Khoảng ngày không hợp lệ (tối đa 93 ngày).</span> : null}
    </div>
  );
}
