'use client';

import { useState } from 'react';
import { RangeBar } from '../../../components/reports/range-bar';
import { EmptyRow, Kpi, KpiRow, PageHeader, StateNote } from '../../../components/ui';
import { useWorkUnit } from '../../../components/work-unit';
import { monthRange, todayVN, validRange } from '../../../lib/report';
import { sendJson, useApi } from '../../../lib/use-api';

type Branch = {
  id: string;
  code: string;
  name: string;
  sites: number;
  staffingRate: number | null;
  required: number;
  filled: number;
  onTimeRate: number | null;
  attended: number;
  late: number;
  incidents: number | null;
  complaints: number | null;
  inspectionAvg: number | null;
  certificateRate: number | null;
  score: {
    score: number | null;
    rating: 'excellent' | 'good' | 'pass' | 'poor' | null;
    ratingLabel: string | null;
    coverage: number;
    items: { key: string; label: string; weight: number; points: number | null }[];
  };
  explanation: { text: string; updatedAt: string } | null;
};
type Finance = {
  branches: Record<string, { revenue: number; cost: number; profit: number; margin: number | null }>;
  totals: { revenue: number; cost: number; profit: number; margin: number | null };
};
type Result = {
  /** Có khi người xem có quyền xem lương/chi phí (payroll.read). */
  finance?: Finance | null;
  totals: {
    staffingRate: number | null;
    onTimeRate: number | null;
    incidents: number | null;
    complaints: number | null;
  };
  hasIncidentData: boolean;
  hasComplaintData: boolean;
  explanationMonth: string;
  branches: Branch[];
};

const RATING_CLASS: Record<string, string> = {
  excellent: 'text-emerald-600',
  good: 'text-sky-600',
  pass: 'text-amber-600',
  poor: 'text-red-600',
};

/** Điểm từng chỉ tiêu của một chi nhánh và ô giải trình (lưu theo tháng của ngày bắt đầu kỳ). */
function BranchScore({ b, month, onSaved }: { b: Branch; month: string; onSaved: () => void }) {
  const [text, setText] = useState(b.explanation?.text ?? '');
  const [msg, setMsg] = useState('');
  async function save() {
    const err = await sendJson('PUT', '/api/reports/kpi/explanation', { orgUnitId: b.id, month, text });
    setMsg(err ?? 'Đã lưu giải trình');
    if (!err) onSaved();
  }
  return (
    <details className="glass p-3">
      <summary className="cursor-pointer font-semibold">
        {b.name}:{' '}
        <span className={b.score.rating ? RATING_CLASS[b.score.rating] : ''}>
          {b.score.score === null ? 'Chưa có dữ liệu' : `${b.score.score} điểm · ${b.score.ratingLabel}`}
        </span>
        <span className="text-soft"> (dữ liệu {b.score.coverage}% bộ chỉ tiêu)</span>
        {b.explanation ? <span className="text-soft"> · có giải trình</span> : null}
      </summary>
      <table className="mt-2 w-full border-collapse">
        <tbody>
          {b.score.items.map((i) => (
            <tr key={i.key}>
              <td className="td">{i.label}</td>
              <td className="td">{i.points === null ? NO_DATA : `${i.points} / ${i.weight}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className="mt-3 block text-sm font-semibold" htmlFor={`gt-${b.id}`}>
        Giải trình tháng {month.slice(5)}/{month.slice(0, 4)}
      </label>
      <textarea
        id={`gt-${b.id}`}
        className="mt-1 w-full rounded border p-2"
        rows={3}
        maxLength={2000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Nguyên nhân điểm thấp, biện pháp khắc phục"
      />
      <button type="button" className="btn mt-2" onClick={() => void save()}>
        Lưu giải trình
      </button>
      {msg ? <span className="ml-3 text-soft">{msg}</span> : null}
    </details>
  );
}

const NO_DATA = 'Chưa có dữ liệu';
const pct = (r: number | null) => (r === null ? NO_DATA : `${(r * 100).toFixed(1)}%`);
const money = (n: number) => `${Math.round(n).toLocaleString('vi-VN')} đ`;
const count = (n: number | null) => (n === null ? NO_DATA : String(n));

/** KPI theo chi nhánh: đủ quân số, đúng giờ, sự cố, khiếu nại. Mục chưa có nguồn dữ liệu hiện "Chưa có dữ liệu". */
export default function KpiPage() {
  const [[from0, to0]] = useState(() => monthRange(todayVN().slice(0, 7)));
  const [from, setFrom] = useState(from0);
  const [to, setTo] = useState(to0);
  const { scoped } = useWorkUnit();
  const res = useApi<Result>(validRange(from, to) ? scoped(`/api/reports/kpi?from=${from}&to=${to}`) : null);
  const d = res.data;

  return (
    <>
      <PageHeader
        scoped
        title="KPI chi nhánh"
        sub="Tỷ lệ đủ quân số, tỷ lệ đúng giờ, số sự cố và số khiếu nại theo từng chi nhánh trong kỳ."
      />
      <RangeBar from={from} to={to} onChange={(a, b) => (setFrom(a), setTo(b))} />
      <KpiRow cols={4}>
        <Kpi label="Đủ quân số" value={pct(d?.totals.staffingRate ?? null)} />
        <Kpi label="Đúng giờ" value={pct(d?.totals.onTimeRate ?? null)} />
        <Kpi label="Sự cố" value={count(d?.totals.incidents ?? null)} />
        <Kpi label="Khiếu nại" value={count(d?.totals.complaints ?? null)} />
      </KpiRow>
      {d?.finance ? (
        <KpiRow cols={3}>
          <Kpi label="Doanh thu nghiệm thu" value={money(d.finance.totals.revenue)} />
          <Kpi label="Chi phí" value={money(d.finance.totals.cost)} />
          <Kpi label="Biên lợi nhuận" value={pct(d.finance.totals.margin)} />
        </KpiRow>
      ) : null}
      <StateNote loading={res.loading && !d} error={res.error} />
      <div className="glass overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {[
                'Chi nhánh',
                'Mục tiêu',
                'Đủ quân số',
                'Đúng giờ',
                'Sự cố',
                'Khiếu nại',
                'Điểm KPI',
                ...(d?.finance ? ['Doanh thu', 'Biên lợi nhuận'] : []),
              ].map((h) => (
                <th key={h} className="th">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(d?.branches ?? []).map((b) => (
              <tr key={b.id} className="hover:bg-brand-500/5">
                <td className="td font-semibold">{b.name}</td>
                <td className="td">{b.sites}</td>
                <td className="td">
                  {pct(b.staffingRate)}
                  {b.required ? (
                    <span className="text-soft">
                      {' '}
                      ({b.filled}/{b.required} suất)
                    </span>
                  ) : null}
                </td>
                <td className="td">
                  {pct(b.onTimeRate)}
                  {b.attended ? (
                    <span className="text-soft">
                      {' '}
                      ({b.late} muộn/{b.attended})
                    </span>
                  ) : null}
                </td>
                <td className={`td ${b.incidents === null ? 'text-soft' : ''}`}>{count(b.incidents)}</td>
                <td className={`td ${b.complaints === null ? 'text-soft' : ''}`}>{count(b.complaints)}</td>
                <td
                  className={`td font-semibold ${b.score.rating ? RATING_CLASS[b.score.rating] : 'text-soft'}`}
                >
                  {b.score.score === null ? NO_DATA : `${b.score.score} · ${b.score.ratingLabel}`}
                </td>
                {d?.finance ? (
                  <>
                    <td className="td">{money(d.finance.branches[b.id]?.revenue ?? 0)}</td>
                    <td className="td">{pct(d.finance.branches[b.id]?.margin ?? null)}</td>
                  </>
                ) : null}
              </tr>
            ))}
            {d && d.branches.length === 0 ? (
              <EmptyRow colSpan={d?.finance ? 9 : 7} text="Không có chi nhánh trong phạm vi." />
            ) : null}
          </tbody>
        </table>
      </div>
      {d && d.branches.length ? (
        <div className="mt-4 grid gap-3">
          <h2 className="font-semibold">Điểm KPI (thang 100) và giải trình</h2>
          <p className="text-soft">
            7 chỉ tiêu: đủ quân số 20, đúng giờ 15, sự cố 15, phản ánh khách hàng 15, kiểm tra mục tiêu 15,
            biên lợi nhuận 10, chứng chỉ nghiệp vụ 10. Chỉ tiêu chưa có dữ liệu được bỏ ra và điểm quy đổi
            lại. Xếp loại: từ 90 xuất sắc, 80 tốt, 65 đạt, dưới 65 cần cải thiện.
          </p>
          {d.branches.map((b) => (
            <BranchScore
              key={`${b.id}-${d.explanationMonth}`}
              b={b}
              month={d.explanationMonth}
              onSaved={res.reload}
            />
          ))}
        </div>
      ) : null}
    </>
  );
}
