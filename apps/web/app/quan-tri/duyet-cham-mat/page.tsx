'use client';

import { useState } from 'react';
import { RangeBar } from '../../../components/reports/range-bar';
import { EmptyRow, PageHeader, Pill, StateNote, useActionError } from '../../../components/ui';
import { addDays, todayVN, validRange } from '../../../lib/report';
import { sendJson, useApi } from '../../../lib/use-api';

type Item = {
  id: string;
  kind: 'in' | 'out';
  at: string;
  site: { code: string; name: string };
  employee: string;
  faceScore: number | null;
  flags: string[];
  status: 'pending' | 'approved' | 'rejected';
  note: string | null;
};

const FLAG: Record<string, [string, string]> = {
  face_mismatch: ['Không khớp', 'p-bad'],
  face_gray: ['Chưa chắc khớp', 'p-warn'],
  face_unverified: ['Chưa đối chiếu', 'p-idle'],
};
const STATUS: Record<string, string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Đã loại',
  all: 'Tất cả',
};

/** Hậu kiểm lượt chấm mặt có cờ: xem điểm khớp, duyệt giữ hoặc loại (hủy lượt chấm, ghi nhật ký). */
export default function FaceReviewPage() {
  const [from, setFrom] = useState(() => addDays(todayVN(), -6));
  const [to, setTo] = useState(todayVN);
  const [status, setStatus] = useState('pending');
  const [flag, setFlag] = useState('');
  const [err, setErr] = useActionError();
  const res = useApi<{ total: number; items: Item[] }>(
    validRange(from, to)
      ? `/api/attendance/face-reviews?status=${status}&from=${from}&to=${to}${flag ? `&flag=${flag}` : ''}`
      : null,
  );
  const items = res.data?.items ?? [];

  async function decide(it: Item, decision: 'approved' | 'rejected') {
    let note: string | undefined;
    if (decision === 'rejected') {
      note = window.prompt('Lý do loại lượt chấm (tối thiểu 5 ký tự)') ?? undefined;
      if (!note) return;
    }
    const e = await sendJson('POST', `/api/attendance/events/${it.id}/face-review`, { decision, note });
    setErr(e ?? '');
    res.reload();
  }

  return (
    <>
      <PageHeader
        title="Duyệt chấm mặt"
        sub="Lượt chấm khuôn mặt không khớp, chưa chắc khớp hoặc chưa đối chiếu được. Lượt vẫn được ghi nhận; duyệt để giữ, loại để hủy (còn nhật ký)."
      />
      <RangeBar from={from} to={to} onChange={(a, b) => (setFrom(a), setTo(b))} />
      <div className="mb-3 flex flex-wrap gap-2">
        {['pending', 'approved', 'rejected', 'all'].map((k) => (
          <button key={k} className={`btn ${status === k ? 'btn-accent' : ''}`} onClick={() => setStatus(k)}>
            {STATUS[k]}
          </button>
        ))}
        <select className="input !w-auto" value={flag} onChange={(e) => setFlag(e.target.value)}>
          <option value="">Mọi cờ</option>
          {Object.entries(FLAG).map(([k, v]) => (
            <option key={k} value={k}>
              {v[0]}
            </option>
          ))}
        </select>
      </div>
      <StateNote loading={res.loading && !res.data} error={res.error || err} />
      <div className="glass overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {['Giờ', 'Mục tiêu', 'Nhân viên', 'Vào/ra', 'Điểm khớp', 'Cờ', 'Trạng thái', ''].map((h) => (
                <th key={h} className="th">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id} className="hover:bg-brand-500/5">
                <td className="td font-mono whitespace-nowrap">
                  {new Date(it.at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                </td>
                <td className="td">{it.site.name}</td>
                <td className="td font-semibold">{it.employee}</td>
                <td className="td">{it.kind === 'in' ? 'Vào' : 'Ra'}</td>
                <td className="td font-mono">
                  {it.faceScore === null ? '–' : `${Math.round(it.faceScore * 100)}%`}
                </td>
                <td className="td space-x-1">
                  {it.flags.map((f) => (
                    <Pill key={f} cls={FLAG[f]?.[1] ?? 'p-idle'}>
                      {FLAG[f]?.[0] ?? f}
                    </Pill>
                  ))}
                </td>
                <td className="td">
                  {STATUS[it.status]}
                  {it.note ? <span className="text-soft"> · {it.note}</span> : null}
                </td>
                <td className="td whitespace-nowrap">
                  {it.status === 'pending' ? (
                    <>
                      <button className="btn" onClick={() => void decide(it, 'approved')}>
                        Duyệt
                      </button>{' '}
                      <button className="btn" onClick={() => void decide(it, 'rejected')}>
                        Loại
                      </button>
                    </>
                  ) : null}
                </td>
              </tr>
            ))}
            {res.data && items.length === 0 ? <EmptyRow colSpan={8} /> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
