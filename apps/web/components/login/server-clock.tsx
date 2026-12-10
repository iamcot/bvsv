'use client';

import { useEffect, useState } from 'react';

const fmt = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hourCycle: 'h23',
});

function format(ms: number) {
  const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, x.value]));
  return { time: `${p.hour}:${p.minute}:${p.second}`, date: `${p.day}/${p.month}/${p.year}` };
}

/** Đồng hồ giờ máy chủ: mốc từ server, client chỉ cộng thời gian đã trôi. */
export function ServerClock({ serverNow, compact = false }: { serverNow: number; compact?: boolean }) {
  const [now, setNow] = useState(serverNow);

  useEffect(() => {
    const offset = serverNow - Date.now();
    const tick = () => setNow(Date.now() + offset);
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [serverNow]);

  const { time, date } = format(now);
  return (
    <span suppressHydrationWarning>
      {compact ? '' : 'GIỜ MÁY CHỦ '}
      {time} · {date}
    </span>
  );
}
