'use client';

import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuth } from './auth-provider';
import { StateNote } from './ui';
import { sendJson, useApi } from '../lib/use-api';
import { Select } from './select';

type Holiday = { date: string; name: string; multiplier: number };
const vn = (d: string) => d.split('-').reverse().join('/');

/** Lịch ngày lễ theo năm (hệ số công ngày lễ, mặc định 3). */
export function HolidaysPanel() {
  const { can } = useAuth();
  const canWrite = can('shifts.write');
  const [year, setYear] = useState(new Date().getFullYear());
  const { data, error, loading, reload } = useApi<Holiday[]>(`/api/holidays?year=${year}`);
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [mult, setMult] = useState('3');
  const [formErr, setFormErr] = useState('');

  async function add(e: FormEvent) {
    e.preventDefault();
    const err = await sendJson('POST', '/api/holidays', {
      date,
      name,
      multiplier: Number(mult.replace(',', '.')),
    });
    if (err) return setFormErr(err);
    setFormErr('');
    setDate('');
    setName('');
    reload();
  }
  async function remove(h: Holiday) {
    if (!window.confirm(`Xóa ngày lễ ${h.name} (${vn(h.date)})?`)) return;
    const err = await sendJson('DELETE', `/api/holidays/${h.date}`);
    if (err) setFormErr(err);
    else reload();
  }

  return (
    <div className="glass p-4 lg:p-5">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-base font-semibold">Lịch ngày lễ</h2>
        <Select
          className="input ml-auto !w-auto"
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
        >
          {[-1, 0, 1, 2].map((o) => {
            const y = new Date().getFullYear() + o;
            return (
              <option key={y} value={y}>
                Năm {y}
              </option>
            );
          })}
        </Select>
      </div>
      <StateNote loading={loading} error={error}>
        <ul className="text-[14px]">
          {(data ?? []).map((h) => (
            <li
              key={h.date}
              className="flex items-center gap-3 border-t border-[rgb(150_120_40/0.12)] py-2 first:border-0"
            >
              <span className="w-28 text-xs">{vn(h.date)}</span>
              <span>{h.name}</span>
              <span className="text-xs text-muted">×{String(h.multiplier).replace('.', ',')}</span>
              {canWrite ? (
                <button className="btn ml-auto !px-2 !py-1" onClick={() => void remove(h)} aria-label="Xóa">
                  <Trash2 size={13} />
                </button>
              ) : null}
            </li>
          ))}
          {!data?.length ? <li className="py-2 text-muted">Chưa có ngày lễ nào trong năm {year}.</li> : null}
        </ul>
      </StateNote>
      {canWrite ? (
        <form
          onSubmit={add}
          className="mt-3 flex flex-wrap items-center gap-2 border-t border-[rgb(150_120_40/0.12)] pt-3"
        >
          <input
            className="input !w-44"
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <input
            className="input min-w-[200px] flex-1"
            placeholder="Tên ngày lễ"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="input !w-28"
            inputMode="decimal"
            aria-label="Hệ số công"
            placeholder="Hệ số (3)"
            value={mult}
            onChange={(e) => setMult(e.target.value)}
          />
          <button type="submit" className="btn btn-accent">
            Thêm ngày lễ
          </button>
          {formErr ? (
            <p role="alert" className="text-[14px] text-red-700 basis-full">
              {formErr}
            </p>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}
