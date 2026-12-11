'use client';

import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { DataTable } from '../../../components/data-table';
import { PageHeader, Pill, StateNote } from '../../../components/ui';
import { HOLIDAYS } from '../../../lib/ops-mock';
import { sendJson, useApi } from '../../../lib/use-api';

type Shift = {
  id: string;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  paidHours: string;
  workUnits: string;
  checkinFrom: string;
  checkinTo: string;
  checkoutFrom: string;
  checkoutTo: string;
  isActive: boolean;
};

const num = (s: string) => String(Number(s)).replace('.', ',');
const EMPTY = {
  code: '',
  name: '',
  startTime: '07:00',
  endTime: '19:00',
  paidHours: '12',
  workUnits: '1',
  checkinFrom: '06:00',
  checkinTo: '08:00',
  checkoutFrom: '18:00',
  checkoutTo: '22:00',
};

export default function ShiftsPage() {
  const { can } = useAuth();
  const { data, error, loading, reload } = useApi<Shift[]>('/api/shift-templates');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [formErr, setFormErr] = useState('');
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  async function create(e: FormEvent) {
    e.preventDefault();
    const err = await sendJson('POST', '/api/shift-templates', {
      ...f,
      paidHours: Number(f.paidHours),
      workUnits: Number(f.workUnits),
    });
    if (err) return setFormErr(err);
    setOpen(false);
    setF(EMPTY);
    setFormErr('');
    reload();
  }

  const field = (k: keyof typeof EMPTY, label: string, props: Record<string, string> = {}) => (
    <label className="text-[13px]">
      {label}
      <input className="input mt-1" value={f[k]} onChange={set(k)} required {...props} />
    </label>
  );

  return (
    <>
      <PageHeader
        title="Mẫu ca"
        sub="Khung giờ chấm cài theo ca (ví dụ 6h–8h, 17h–22h), không phải khung khóa. Ca qua đêm tính theo ngày bắt đầu ca."
        actions={
          can('shifts.write') ? (
            <button className="btn btn-accent" onClick={() => setOpen((o) => !o)}>
              <Plus size={15} /> Thêm mẫu ca
            </button>
          ) : null
        }
      />
      {open ? (
        <form onSubmit={create} className="glass mb-4 grid gap-2 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {field('code', 'Mã ca', { maxLength: '32' })}
          {field('name', 'Tên ca', { maxLength: '100' })}
          {field('startTime', 'Giờ vào (HH:mm)', { pattern: '\\d{2}:\\d{2}' })}
          {field('endTime', 'Giờ ra (HH:mm)', { pattern: '\\d{2}:\\d{2}' })}
          {field('checkinFrom', 'Chấm vào từ', { pattern: '\\d{2}:\\d{2}' })}
          {field('checkinTo', 'Chấm vào đến', { pattern: '\\d{2}:\\d{2}' })}
          {field('checkoutFrom', 'Chấm ra từ', { pattern: '\\d{2}:\\d{2}' })}
          {field('checkoutTo', 'Chấm ra đến', { pattern: '\\d{2}:\\d{2}' })}
          {field('paidHours', 'Giờ tính lương', { inputMode: 'decimal' })}
          {field('workUnits', 'Số công', { inputMode: 'decimal' })}
          <div className="flex items-end gap-2 sm:col-span-2">
            <button type="submit" className="btn btn-accent">
              Tạo
            </button>
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              Hủy
            </button>
          </div>
          {formErr ? (
            <p role="alert" className="text-[13px] text-red-700 sm:col-span-2 lg:col-span-4">
              {formErr}
            </p>
          ) : null}
        </form>
      ) : null}
      <StateNote loading={loading} error={error}>
        <div className="mb-4">
          <DataTable
            rows={data ?? []}
            rowKey={(s) => s.id}
            columns={[
              {
                key: 'code',
                header: 'Mã',
                cell: (s) => s.code,
                sort: (s) => s.code,
                className: 'font-mono text-xs',
              },
              {
                key: 'name',
                header: 'Tên ca',
                cell: (s) => s.name,
                sort: (s) => s.name,
                className: 'font-semibold',
              },
              {
                key: 'time',
                header: 'Giờ ca',
                cell: (s) => `${s.startTime}–${s.endTime}${s.crossesMidnight ? ' (qua đêm)' : ''}`,
                sort: (s) => s.startTime,
                className: 'font-mono text-xs whitespace-nowrap',
              },
              {
                key: 'window',
                header: 'Khung giờ chấm',
                cell: (s) => `${s.checkinFrom}–${s.checkinTo} vào · ${s.checkoutFrom}–${s.checkoutTo} ra`,
                className: 'font-mono text-xs',
              },
              { key: 'hours', header: 'Giờ', cell: (s) => num(s.paidHours), className: 'font-mono' },
              { key: 'units', header: 'Công', cell: (s) => num(s.workUnits), className: 'font-mono' },
              {
                key: 'st',
                header: 'Trạng thái',
                cell: (s) => (
                  <Pill cls={s.isActive ? 'p-ok' : 'p-idle'}>{s.isActive ? 'Đang dùng' : 'Ngừng'}</Pill>
                ),
              },
            ]}
            empty="Chưa có mẫu ca nào."
          />
        </div>
      </StateNote>
      <div className="glass p-4">
        <h2 className="hud mb-2">Lịch ngày lễ (minh họa, chưa có API)</h2>
        <ul className="text-[13px]">
          {HOLIDAYS.map((h) => (
            <li
              key={h.date}
              className="flex gap-3 border-t border-[rgb(150_120_40/0.12)] py-2 first:border-0"
            >
              <span className="w-28 font-mono text-xs">{h.date}</span>
              {h.name}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
