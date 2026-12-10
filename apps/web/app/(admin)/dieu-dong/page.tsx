'use client';

import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { DataTable } from '../../../components/data-table';
import { PageHeader, Pill } from '../../../components/ui';
import { DISPATCHES, SITES_LIVE, type Dispatch } from '../../../lib/ops-mock';
import { EMPLOYEES } from '../../../lib/mock';

const ST = {
  draft: ['Nháp', 'p-idle'],
  active: ['Đang hiệu lực', 'p-ok'],
  expired: ['Hết hạn', 'p-idle'],
  cancelled: ['Đã hủy', 'p-bad'],
} as const;

export default function DispatchPage() {
  const [items, setItems] = useState<Dispatch[]>(DISPATCHES);
  const [form, setForm] = useState(false);
  const [emp, setEmp] = useState(EMPLOYEES[0]!.name);
  const [to, setTo] = useState(SITES_LIVE[0]!.name);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [reason, setReason] = useState('');

  function add(e: FormEvent) {
    e.preventDefault();
    if (!start || !end || !reason.trim()) return;
    setItems((xs) => [
      {
        id: `DD-${String(430 + xs.length)}`,
        employee: emp,
        from: '–',
        to,
        start,
        end,
        reason,
        status: 'active',
      },
      ...xs,
    ]);
    setForm(false);
    setReason('');
  }

  return (
    <>
      <PageHeader
        title="Điều động"
        sub="Cán bộ bên nhận thấy nhân sự điều động trong đúng khoảng thời gian, hết hạn thì mất quyền."
        actions={
          <button className="btn btn-accent" onClick={() => setForm((f) => !f)}>
            <Plus size={15} /> Lệnh điều động
          </button>
        }
      />
      {form ? (
        <form onSubmit={add} className="glass mb-4 grid gap-2 p-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-[13px]">
            Nhân sự
            <select className="input mt-1" value={emp} onChange={(e) => setEmp(e.target.value)}>
              {EMPLOYEES.slice(0, 20).map((x) => (
                <option key={x.id}>{x.name}</option>
              ))}
            </select>
          </label>
          <label className="text-[13px]">
            Mục tiêu nhận
            <select className="input mt-1" value={to} onChange={(e) => setTo(e.target.value)}>
              {SITES_LIVE.map((s) => (
                <option key={s.code}>{s.name}</option>
              ))}
            </select>
          </label>
          <label className="text-[13px]">
            Từ
            <input
              className="input mt-1"
              placeholder="10/12 07:00"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label className="text-[13px]">
            Đến
            <input
              className="input mt-1"
              placeholder="10/12 19:00"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <label className="text-[13px] sm:col-span-2">
            Lý do
            <input className="input mt-1" value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-3">
            <button type="submit" className="btn btn-accent">
              Tạo lệnh
            </button>
            <button type="button" className="btn" onClick={() => setForm(false)}>
              Hủy
            </button>
          </div>
        </form>
      ) : null}
      <DataTable
        rows={items}
        rowKey={(d) => d.id}
        columns={[
          { key: 'id', header: 'Mã', cell: (d) => d.id, sort: (d) => d.id, className: 'font-mono text-xs' },
          {
            key: 'employee',
            header: 'Nhân sự',
            cell: (d) => d.employee,
            sort: (d) => d.employee,
            className: 'font-semibold whitespace-nowrap',
          },
          { key: 'from', header: 'Từ mục tiêu', cell: (d) => d.from },
          { key: 'to', header: 'Đến mục tiêu', cell: (d) => d.to },
          {
            key: 'time',
            header: 'Hiệu lực',
            cell: (d) => `${d.start} → ${d.end}`,
            className: 'font-mono text-xs whitespace-nowrap',
          },
          { key: 'reason', header: 'Lý do', cell: (d) => d.reason, className: 'min-w-[180px] text-soft' },
          {
            key: 'status',
            header: 'Trạng thái',
            cell: (d) => <Pill cls={ST[d.status][1]}>{ST[d.status][0]}</Pill>,
            sort: (d) => d.status,
          },
          {
            key: 'act',
            header: '',
            cell: (d) =>
              d.status === 'active' || d.status === 'draft' ? (
                <button
                  className="btn !px-2 !py-1"
                  onClick={() =>
                    setItems((xs) => xs.map((x) => (x.id === d.id ? { ...x, status: 'cancelled' } : x)))
                  }
                >
                  Hủy
                </button>
              ) : null,
          },
        ]}
      />
    </>
  );
}
