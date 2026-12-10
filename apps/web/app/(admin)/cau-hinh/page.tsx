'use client';

import { useState } from 'react';
import { PageHeader } from '../../../components/ui';

export default function SettingsPage() {
  const [saved, setSaved] = useState(false);
  const [lockHour, setLockHour] = useState('09:00');
  const [gps, setGps] = useState(true);
  const [facePct, setFacePct] = useState('0.80');
  const [levels, setLevels] = useState('2');
  const touch =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v);
      setSaved(false);
    };

  return (
    <>
      <PageHeader
        title="Cấu hình quy tắc"
        sub="Các quy tắc áp dụng toàn công ty (minh họa, chưa lưu thật)."
      />
      <div className="glass max-w-xl space-y-4 p-4">
        <label className="block text-[13px] font-semibold">
          Giờ khóa công tự động mỗi ngày
          <input
            className="input mt-1 font-normal"
            value={lockHour}
            onChange={(e) => touch(setLockHour)(e.target.value)}
          />
        </label>
        <label className="block text-[13px] font-semibold">
          Ngưỡng khớp khuôn mặt tối thiểu
          <input
            className="input mt-1 font-normal"
            value={facePct}
            onChange={(e) => touch(setFacePct)(e.target.value)}
          />
        </label>
        <label className="block text-[13px] font-semibold">
          Số cấp duyệt đơn giải trình
          <select
            className="input mt-1 font-normal"
            value={levels}
            onChange={(e) => touch(setLevels)(e.target.value)}
          >
            <option>1</option>
            <option>2</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-[13px] font-semibold">
          <input
            type="checkbox"
            className="accent-brand-600"
            checked={gps}
            onChange={(e) => touch(setGps)(e.target.checked)}
          />{' '}
          Bắt buộc trong bán kính mục tiêu khi chấm
        </label>
        <div className="flex items-center gap-3">
          <button className="btn btn-accent" onClick={() => setSaved(true)}>
            Lưu
          </button>
          {saved ? <span className="text-xs text-green-700">Đã lưu (mô phỏng)</span> : null}
        </div>
      </div>
    </>
  );
}
