'use client';

import { Alert, Button, Space } from 'antd';
import { addDays, monthRange, todayVN, validRange } from '../../lib/report';
import { RangeInput } from '../antd-inputs';

/** Chọn khoảng ngày cho báo cáo (antd RangePicker), kèm lối tắt "7 ngày qua" và "tháng này". */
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
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <RangeInput from={from} to={to} onChange={onChange} />
      <Space.Compact>
        <Button onClick={() => onChange(addDays(todayVN(), -6), todayVN())}>7 ngày qua</Button>
        <Button
          onClick={() => {
            const [a, b] = monthRange(todayVN().slice(0, 7));
            onChange(a, b);
          }}
        >
          Tháng này
        </Button>
      </Space.Compact>
      {!ok ? (
        <Alert
          type="error"
          showIcon
          title="Khoảng ngày không hợp lệ (tối đa 93 ngày)."
          style={{ padding: '4px 12px' }}
        />
      ) : null}
    </div>
  );
}
