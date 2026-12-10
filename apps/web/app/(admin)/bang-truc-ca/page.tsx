'use client';

import { useMemo, useState } from 'react';
import { Kpi, PageHeader, Pill } from '../../../components/ui';
import { ALERTS, SITES_LIVE, TODAY } from '../../../lib/ops-mock';

const STATE = {
  ok: { cls: 'p-ok', color: '#16a34a', text: 'Đủ' },
  warn: { cls: 'p-warn', color: '#f59e0b', text: 'Sắp tới ca / thiếu' },
  bad: { cls: 'p-bad', color: '#dc2626', text: 'Thủng' },
  idle: { cls: 'p-idle', color: '#94a3b8', text: 'Chưa tới ca' },
} as const;

export default function LiveBoardPage() {
  const [region, setRegion] = useState('');
  const rows = useMemo(() => SITES_LIVE.filter((s) => !region || s.region === region), [region]);
  const planned = rows.reduce((n, s) => n + s.planned, 0);
  const present = rows.reduce((n, s) => n + s.present, 0);
  const gaps = rows.filter((s) => s.state === 'bad').length;
  const open = ALERTS.filter((a) => a.status !== 'closed');

  return (
    <>
      <PageHeader
        title="Bảng trực ca"
        sub={`${TODAY} · dữ liệu minh họa, realtime sẽ có ở P4-03`}
        actions={
          <select className="input w-auto" value={region} onChange={(e) => setRegion(e.target.value)}>
            <option value="">Toàn công ty</option>
            <option>Miền Bắc</option>
            <option>Miền Trung</option>
            <option>Miền Nam</option>
          </select>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Đang trực"
          value={`${present} / ${planned}`}
          hint={`${planned ? Math.round((present / planned) * 100) : 0}% định biên`}
        />
        <Kpi label="Mục tiêu thủng" value={gaps} hint="Cần xử lý ngay" />
        <Kpi label="Mục tiêu theo dõi" value={rows.length} />
        <Kpi label="Cảnh báo đang mở" value={open.length} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <div className="glass overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {['Mục tiêu', 'Ca', 'Đã vào', 'Phụ trách', 'Tình trạng'].map((h) => (
                  <th key={h} className="th">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.code} className="hover:bg-brand-500/5">
                  <td className="td min-w-[200px] font-semibold">
                    {s.name}
                    <div className="font-mono text-[11px] font-normal text-[#6b5d33]">
                      {s.code}
                      {s.single ? ' · chốt lẻ' : ''}
                    </div>
                  </td>
                  <td className="td font-mono whitespace-nowrap text-xs">{s.shift}</td>
                  <td className="td whitespace-nowrap">
                    <span className="mr-2 inline-block h-1.5 w-20 overflow-hidden rounded-[1px] bg-[#eee7d2] align-middle">
                      <i
                        className="block h-full"
                        style={{
                          width: `${(s.present / s.planned) * 100}%`,
                          background: STATE[s.state].color,
                        }}
                      />
                    </span>
                    <span className="font-mono text-xs">
                      {s.present}/{s.planned}
                    </span>
                  </td>
                  <td className="td whitespace-nowrap">{s.lead}</td>
                  <td className="td">
                    <Pill cls={STATE[s.state].cls}>{s.note}</Pill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-4">
          <div className="glass p-3.5">
            <h2 className="hud mb-2">Cảnh báo đang mở</h2>
            {open.map((a) => (
              <div
                key={a.id}
                className={`mb-2 flex gap-2.5 rounded-[2px] border-l-[3px] p-2.5 ${a.level === 'bad' ? 'border-red-600 bg-red-100/50' : 'border-amber-500 bg-amber-100/50'}`}
              >
                <div>
                  <div className="text-[13px] font-semibold">{a.title}</div>
                  <div className="mt-0.5 text-xs text-[#6b5d33]">{a.detail}</div>
                </div>
                <div className="ml-auto font-mono text-xs font-semibold whitespace-nowrap">{a.minutes}′</div>
              </div>
            ))}
          </div>
          <div className="glass p-3.5">
            <h2 className="hud mb-2">Bản đồ mục tiêu (minh họa)</h2>
            <div
              className="relative h-60 overflow-hidden rounded-md border border-[rgb(150_120_40/0.22)]"
              style={{
                background:
                  'linear-gradient(rgb(232 180 35/.1) 1px,transparent 1px) 0 0/22px 22px,linear-gradient(90deg,rgb(232 180 35/.1) 1px,transparent 1px) 0 0/22px 22px,#fbf7ea',
              }}
            >
              {rows.map((s) => (
                <span
                  key={s.code}
                  title={`${s.name}: ${s.note}`}
                  className={`absolute size-3.5 rounded-full border-2 border-white shadow ${s.state === 'bad' ? 'animate-pulse' : ''}`}
                  style={{ left: `${s.x}%`, top: `${s.y}%`, background: STATE[s.state].color }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
