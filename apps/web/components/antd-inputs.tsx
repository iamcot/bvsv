'use client';

import { DatePicker, Segmented } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import type { CSSProperties, ReactNode } from 'react';

const toDay = (s: string | null | undefined, fmt: string): Dayjs | null => (s ? dayjs(s, fmt) : null);

/** antd DatePicker nhận và trả chuỗi `YYYY-MM-DD` (rỗng = chưa chọn). */
export function DateInput({
  value,
  onChange,
  allowClear = false,
  placeholder = 'Chọn ngày',
  style,
  disabled,
  min,
  max,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  allowClear?: boolean;
  placeholder?: string;
  style?: CSSProperties;
  disabled?: boolean;
  min?: string;
  max?: string;
  id?: string;
}) {
  return (
    <DatePicker
      id={id}
      value={toDay(value, 'YYYY-MM-DD')}
      onChange={(d) => onChange(d ? d.format('YYYY-MM-DD') : '')}
      format="DD/MM/YYYY"
      allowClear={allowClear}
      placeholder={placeholder}
      disabled={disabled}
      style={{ width: 150, ...style }}
      disabledDate={
        min || max
          ? (d) =>
              (min ? d.isBefore(dayjs(min), 'day') : false) || (max ? d.isAfter(dayjs(max), 'day') : false)
          : undefined
      }
    />
  );
}

/** antd DatePicker chọn tháng, chuỗi `YYYY-MM`. */
export function MonthInput({
  value,
  onChange,
  style,
  allowClear = false,
}: {
  value: string;
  onChange: (v: string) => void;
  style?: CSSProperties;
  allowClear?: boolean;
}) {
  return (
    <DatePicker
      picker="month"
      value={toDay(value, 'YYYY-MM')}
      onChange={(d) => onChange(d ? d.format('YYYY-MM') : '')}
      format="MM/YYYY"
      allowClear={allowClear}
      placeholder="Chọn tháng"
      style={{ width: 130, ...style }}
    />
  );
}

/** antd RangePicker, hai chuỗi `YYYY-MM-DD`. */
export function RangeInput({
  from,
  to,
  onChange,
  allowClear = false,
  style,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  allowClear?: boolean;
  style?: CSSProperties;
}) {
  return (
    <DatePicker.RangePicker
      value={[toDay(from, 'YYYY-MM-DD'), toDay(to, 'YYYY-MM-DD')]}
      onChange={(v) => onChange(v?.[0]?.format('YYYY-MM-DD') ?? '', v?.[1]?.format('YYYY-MM-DD') ?? '')}
      format="DD/MM/YYYY"
      allowClear={allowClear}
      allowEmpty={allowClear ? [true, true] : undefined}
      style={style}
    />
  );
}

/** antd Segmented có kiểu khóa chặt. */
export function Seg<K extends string>({
  value,
  onChange,
  options,
  size,
  block,
}: {
  value: K;
  onChange: (v: K) => void;
  options: readonly (readonly [K, ReactNode])[];
  size?: 'small' | 'middle' | 'large';
  block?: boolean;
}) {
  return (
    <Segmented<K>
      value={value}
      onChange={onChange}
      size={size}
      block={block}
      options={options.map(([k, l]) => ({ value: k, label: l }))}
    />
  );
}
