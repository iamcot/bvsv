'use client';

import { Download, Lock } from 'lucide-react';
import { useState } from 'react';
import { PageHeader, Pill } from '../../../components/ui';
import { DAY_EVENTS, DAY_LABELS, LOCKED_UNTIL_DAY, TIMESHEET, type DayCode } from '../../../lib/ops-mock';

const CELL: Record<DayCode, string> = {
  ok: 'bg-green-100 text-green-800',
  n: 'bg-indigo-950 text-indigo-200',
  l: 'bg-amber-100 text-amber-800',
  a: 'bg-red-100 text-red-800',
  o: 'bg-slate-100 text-slate-400',
  f: 'bg-brand-100 text-brand-700 outline-dashed outline-1 outline-brand-600',
};

export default function TimesheetPage() {
  const [sel, setSel] = useState<{ row: string; day: number } | null>(null);
  const row = TIMESHEET.find((r) => r.id === sel?.row);

  return (
    <>
      <PageHeader
        title="Bảng công tháng 12/2026"
        sub={`Kỳ 01/12 – 31/12 · ngày 1–${LOCKED_UNTIL_DAY} đã khóa, sửa chỉ qua đơn giải trình`}
        actions={
          <button className="btn" disabled title="Có ở P5">
            <Download size={15} /> Xuất Excel lương
          </button>
        }
      />
      <div className="glass overflow-x-auto p-3">
        <table className="border-collapse font-mono text-[11.5px]">
          <thead>
            <tr>
              <th className="th sticky left-0 bg-[#f6efd6]">Nhân viên</th>
              {Array.from({ length: 31 }, (_, i) => (
                <th key={i} className="th !px-1 text-center">
                  {i + 1 <= LOCKED_UNTIL_DAY ? <Lock size={9} className="mx-auto mb-px" /> : null}
                  {i + 1}
                </th>
              ))}
              {['Công', 'Giờ', 'Đêm', 'MT'].map((h) => (
                <th key={h} className="th">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TIMESHEET.map((r) => (
              <tr key={r.id}>
                <td className="td sticky left-0 bg-[#fbf8ee] font-sans whitespace-nowrap">
                  <b className="text-[12.5px]">{r.name}</b>
                  <div className="text-[10.5px] text-[#6b5d33]">{r.cccd}</div>
                </td>
                {r.days.map((c, i) => (
                  <td
                    key={i}
                    className="!p-0.5 text-center"
                    style={{ borderTop: '1px solid rgb(150 120 40/.12)' }}
                  >
                    <button
                      onClick={() => setSel({ row: r.id, day: i + 1 })}
                      className={`min-w-[26px] rounded-[2px] py-0.5 ${CELL[c.c]} ${sel?.row === r.id && sel.day === i + 1 ? 'ring-2 ring-ink' : ''}`}
                    >
                      {c.v}
                    </button>
                  </td>
                ))}
                <td className="td font-bold">{r.total}</td>
                <td className="td">{r.hours}</td>
                <td className="td">{r.night}</td>
                <td className="td font-sans whitespace-nowrap">
                  {r.sites}{' '}
                  {r.flag ? <Pill cls={r.flag === 'ĐIỀU ĐỘNG' ? 'p-gold' : 'p-bad'}>{r.flag}</Pill> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#6b5d33]">
          {(Object.keys(DAY_LABELS) as DayCode[]).map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <i className={`inline-block size-3 rounded-[2px] ${CELL[k]}`} />
              {DAY_LABELS[k]}
            </span>
          ))}
        </div>
      </div>

      {row && sel ? (
        <div className="glass mt-4 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <b>
              {row.name} · ngày {sel.day}/12/2026
            </b>
            {sel.day <= LOCKED_UNTIL_DAY ? (
              <Pill cls="p-warn">ĐÃ KHÓA</Pill>
            ) : (
              <Pill cls="p-ok">ĐANG MỞ</Pill>
            )}
            <button className="btn ml-auto !py-1" onClick={() => setSel(null)}>
              Đóng
            </button>
          </div>
          <div className="mt-3 border-l-2 border-[rgb(150_120_40/0.22)] pl-3 text-[13px]">
            {DAY_EVENTS.map((e, i) => (
              <p key={i} className="mb-2">
                <b className="font-mono text-[11px] text-brand-700">{e.t}</b> {e.text}{' '}
                <span className="text-[#6b5d33]">· {e.by}</span>
              </p>
            ))}
          </div>
          {sel.day <= LOCKED_UNTIL_DAY ? (
            <p className="mt-2 text-xs text-[#6b5d33]">Muốn sửa công ngày này: lập đơn giải trình.</p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
