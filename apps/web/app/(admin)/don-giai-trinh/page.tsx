'use client';

import { useState } from 'react';
import { PageHeader, Pill } from '../../../components/ui';
import { REQUESTS, type Request } from '../../../lib/ops-mock';

const ST = {
  pending: ['Chờ duyệt', 'p-warn'],
  approved: ['Đã duyệt', 'p-ok'],
  rejected: ['Từ chối', 'p-bad'],
} as const;

export default function RequestsPage() {
  const [items, setItems] = useState<Request[]>(REQUESTS);
  const [sel, setSel] = useState(REQUESTS[0]!.id);
  const [filter, setFilter] = useState<'all' | Request['status']>('all');
  const cur = items.find((r) => r.id === sel)!;
  const view = items.filter((r) => filter === 'all' || r.status === filter);
  const pending = items.filter((r) => r.status === 'pending').length;

  function decide(status: 'approved' | 'rejected') {
    setItems((xs) =>
      xs.map((x) => {
        if (x.id !== sel) return x;
        const step = x.step + 1;
        if (status === 'rejected')
          return { ...x, status, log: [...x.log, { t: 'Vừa xong', text: 'Từ chối' }] };
        const done = step >= x.steps;
        return {
          ...x,
          step: Math.min(step, x.steps) as Request['step'],
          status: done ? 'approved' : 'pending',
          log: [
            ...x.log,
            { t: 'Vừa xong', text: done ? 'Duyệt cuối, công đã cập nhật' : `Duyệt cấp ${step}` },
          ],
        };
      }),
    );
  }

  return (
    <>
      <PageHeader
        title="Đơn giải trình"
        sub={`${pending} đơn chờ duyệt. Công đã khóa chỉ sửa qua đơn được duyệt đủ cấp.`}
        actions={
          <select
            className="input w-auto"
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
          >
            <option value="all">Tất cả</option>
            <option value="pending">Chờ duyệt</option>
            <option value="approved">Đã duyệt</option>
            <option value="rejected">Từ chối</option>
          </select>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="glass overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {['Mã', 'Nhân viên', 'Ngày công', 'Loại', 'Người lập', 'Trạng thái'].map((h) => (
                  <th key={h} className="th">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setSel(r.id)}
                  className={`cursor-pointer hover:bg-brand-500/5 ${sel === r.id ? 'bg-brand-500/12' : ''}`}
                >
                  <td className="td font-mono text-xs">{r.id}</td>
                  <td className="td font-semibold whitespace-nowrap">{r.employee}</td>
                  <td className="td font-mono text-xs whitespace-nowrap">{r.day}</td>
                  <td className="td">{r.type}</td>
                  <td className="td whitespace-nowrap">{r.by}</td>
                  <td className="td">
                    <Pill cls={ST[r.status][1]}>
                      {ST[r.status][0]}
                      {r.status === 'pending' ? ` ${r.step + 1}/${r.steps}` : ''}
                    </Pill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="glass p-4">
          <div className="hud">
            {cur.id} · {cur.type}
          </div>
          <div className="mt-1.5 text-base font-bold">{cur.employee}</div>
          <div className="font-mono text-xs text-[#6b5d33]">{cur.day}</div>
          <div className="my-3 flex">
            {Array.from({ length: cur.steps }, (_, i) => (
              <div key={i} className="flex-1 text-center text-[11.5px] text-[#6b5d33]">
                <i
                  className={`mx-auto mb-1 block size-3 rounded-full ${i < cur.step ? 'bg-green-600' : i === cur.step && cur.status === 'pending' ? 'bg-brand-500 ring-4 ring-brand-500/30' : 'bg-[#ddd3b4]'}`}
                />
                Cấp {i + 1}
              </div>
            ))}
          </div>
          <p className="text-[13px]">
            <b>Lý do:</b> {cur.reason}
          </p>
          <div className="mt-3 border-l-2 border-[rgb(150_120_40/0.22)] pl-3 text-xs">
            {cur.log.map((l, i) => (
              <p key={i} className="mb-2">
                <b className="font-mono text-[11px] text-brand-700">{l.t}</b> {l.text}
              </p>
            ))}
          </div>
          {cur.status === 'pending' ? (
            <div className="mt-3 flex gap-2">
              <button className="btn flex-1" onClick={() => decide('rejected')}>
                Từ chối
              </button>
              <button className="btn btn-accent flex-[2]" onClick={() => decide('approved')}>
                Duyệt{cur.step + 1 >= cur.steps ? ' & cập nhật công' : ''}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
