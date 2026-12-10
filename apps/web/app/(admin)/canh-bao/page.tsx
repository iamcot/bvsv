'use client';

import { useState } from 'react';
import { PageHeader, Pill } from '../../../components/ui';
import { ALERTS, type Alert } from '../../../lib/ops-mock';

const ST = {
  open: { t: 'Chưa nhận', c: 'p-bad' },
  ack: { t: 'Đang xử lý', c: 'p-warn' },
  closed: { t: 'Đã đóng', c: 'p-ok' },
} as const;

export default function AlertsPage() {
  const [items, setItems] = useState<Alert[]>(ALERTS);
  const [filter, setFilter] = useState<'all' | Alert['status']>('all');
  const set = (id: string, patch: Partial<Alert>) =>
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const view = items.filter((a) => filter === 'all' || a.status === filter);

  return (
    <>
      <PageHeader title="Cảnh báo" sub="Nhận, điều người thay, đóng kèm lý do (minh họa, chưa nối API)." />
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(['all', 'open', 'ack', 'closed'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-md border px-3 py-1.5 text-[12.5px] ${filter === f ? 'border-ink bg-ink text-brand-500' : 'border-[rgb(150_120_40/0.25)] bg-white/60'}`}
          >
            {f === 'all' ? 'Tất cả' : ST[f].t}
          </button>
        ))}
      </div>
      <div className="space-y-2.5">
        {view.map((a) => (
          <div
            key={a.id}
            className={`glass border-l-[3px] p-3.5 ${a.level === 'bad' ? '!border-l-red-600' : '!border-l-amber-500'}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <b>{a.title}</b>
              <Pill cls={ST[a.status].c}>{ST[a.status].t}</Pill>
              <span className="ml-auto font-mono text-xs text-[#6b5d33]">
                {a.id} · {a.site} · {a.minutes}′
              </span>
            </div>
            <p className="mt-1 text-[13px] text-[#4a3f1a]">{a.detail}</p>
            {a.owner ? <p className="mt-1 text-xs text-[#6b5d33]">Phụ trách: {a.owner}</p> : null}
            {a.status !== 'closed' ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {a.status === 'open' ? (
                  <button
                    className="btn btn-accent"
                    onClick={() => set(a.id, { status: 'ack', owner: 'Quản trị viên' })}
                  >
                    Nhận xử lý
                  </button>
                ) : null}
                <button
                  className="btn"
                  onClick={() => set(a.id, { detail: `${a.detail} Đã điều người thay.` })}
                >
                  Điều người thay
                </button>
                <button className="btn" onClick={() => set(a.id, { status: 'closed' })}>
                  Đóng
                </button>
              </div>
            ) : null}
          </div>
        ))}
        {view.length === 0 ? (
          <div className="glass p-8 text-center text-[#6b5d33]">Không có cảnh báo.</div>
        ) : null}
      </div>
    </>
  );
}
