'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Select } from '../../../components/select';
import { EmptyRow, Kpi, PageHeader, StateNote } from '../../../components/ui';
import { useWorkUnit } from '../../../components/work-unit';
import { useApi } from '../../../lib/use-api';
import {
  addDays,
  fmtDate,
  fmtNum,
  fmtPct,
  fmtHours,
  monthRange,
  rateTone,
  todayVN,
  validRange,
  type Metrics,
  type Summary,
} from '../../../lib/report';

const SITE_PAGE = 20;

export default function ReportsPage() {
  const [mode, setMode] = useState<'month' | 'range'>('month');
  const [month, setMonth] = useState(() => todayVN().slice(0, 7));
  const [rFrom, setRFrom] = useState(() => addDays(todayVN(), -6));
  const [rTo, setRTo] = useState(todayVN);
  const [unit, setUnit] = useState('');
  const [site, setSite] = useState('');
  const [siteLimit, setSiteLimit] = useState(SITE_PAGE);
  const [showDays, setShowDays] = useState(false);

  const [from, to] = mode === 'month' ? monthRange(month) : [rFrom, rTo];
  const valid = validRange(from, to);
  const { scoped } = useWorkUnit();
  const report = useApi<Summary>(
    valid
      ? scoped(
          `/api/reports/summary?from=${from}&to=${to}${unit ? `&orgUnitId=${unit}` : ''}${site ? `&siteId=${site}` : ''}`,
        )
      : null,
  );
  const r = report.data;
  const units = r?.options.units ?? [];
  const regions = units.filter((u) => u.kind === 'region');

  function shiftMonth(n: number) {
    const [y, m] = month.split('-').map(Number) as [number, number];
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }

  return (
    <>
      <PageHeader
        scoped
        title="Báo cáo tổng quan"
        sub={`${fmtDate(from)} – ${fmtDate(to)} · theo phạm vi quyền của bạn. Chỉ xem trên web, mẫu xuất Excel sẽ làm sau.`}
      />
      <div className="glass mb-3 flex flex-wrap items-center gap-2 p-3">
        <Select
          className="input w-auto"
          value={mode}
          onChange={(e) => setMode(e.target.value as typeof mode)}
          aria-label="Kiểu xem"
        >
          <option value="month">Theo tháng</option>
          <option value="range">Khoảng tùy ý</option>
        </Select>
        {mode === 'month' ? (
          <>
            <button className="btn" aria-label="Tháng trước" onClick={() => shiftMonth(-1)}>
              <ChevronLeft size={15} />
            </button>
            <input
              type="month"
              className="input w-auto"
              value={month}
              onChange={(e) => e.target.value && setMonth(e.target.value)}
            />
            <button className="btn" aria-label="Tháng sau" onClick={() => shiftMonth(1)}>
              <ChevronRight size={15} />
            </button>
          </>
        ) : (
          <>
            <input
              type="date"
              className="input w-auto"
              value={rFrom}
              onChange={(e) => e.target.value && setRFrom(e.target.value)}
            />
            <span>→</span>
            <input
              type="date"
              className="input w-auto"
              value={rTo}
              onChange={(e) => e.target.value && setRTo(e.target.value)}
            />
          </>
        )}
        <Select
          className="input w-auto max-w-[240px]"
          value={unit}
          onChange={(e) => {
            setUnit(e.target.value);
            setSite('');
            setSiteLimit(SITE_PAGE);
          }}
          aria-label="Miền / chi nhánh"
        >
          <option value="">Mọi miền / chi nhánh</option>
          {regions.map((g) => [
            <option key={g.id} value={g.id}>
              {g.name}
            </option>,
            ...units
              .filter((b) => b.parentId === g.id)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {`— ${b.name}`}
                </option>
              )),
          ])}
          {units
            .filter((b) => b.kind === 'branch' && !regions.some((g) => g.id === b.parentId))
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
        </Select>
        <Select
          className="input w-auto max-w-[280px]"
          value={site}
          onChange={(e) => setSite(e.target.value)}
          aria-label="Mục tiêu"
        >
          <option value="">Mọi mục tiêu ({r?.options.sites.length ?? 0})</option>
          {(r?.options.sites ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {`${s.name} · ${s.code}`}
            </option>
          ))}
        </Select>
      </div>
      {!valid ? (
        <p role="alert" className="mb-3 text-[13px] text-red-700">
          Khoảng ngày không hợp lệ (ngày kết thúc phải sau ngày bắt đầu, tối đa 93 ngày).
        </p>
      ) : null}

      <StateNote loading={report.loading && !r} error={report.error}>
        {r ? (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Kpi
                label="Tỷ lệ đủ người"
                value={fmtPct(r.totals.rate)}
                hint={`${fmtNum(r.totals.filled)}/${fmtNum(r.totals.required)} lượt người theo định biên`}
              />
              <Kpi
                label="Ca thiếu người"
                value={fmtNum(r.totals.shortSlots)}
                hint={`trên ${fmtNum(r.totals.slots)} ca có định biên`}
              />
              <Kpi
                label="Thủng vị trí"
                value={fmtNum(r.totals.gapAlerts)}
                hint={`tổng ${fmtHours(r.totals.gapMinutes)} thiếu người`}
              />
              <Kpi
                label="Điều động"
                value={fmtNum(r.totals.dispatches)}
                hint={`${fmtNum(r.totals.staffRequests)} lần xin người bù`}
              />
              <Kpi
                label="Tổng công"
                value={fmtNum(r.totals.workUnits)}
                hint={`vắng ${fmtNum(r.totals.absent)} · muộn ${fmtNum(r.totals.late)} · phép ${fmtNum(r.totals.leave)}`}
              />
            </div>
            {r.totals.pending > 0 ? (
              <p className="mb-3 text-xs text-muted">
                Còn {fmtNum(r.totals.pending)} ca chưa chốt công (chưa tới giờ khóa), số liệu các ngày đó sẽ
                đổi khi khóa công.
              </p>
            ) : null}

            <DailyChart days={r.byDay} today={r.today} />

            <div className="glass mb-4 overflow-x-auto p-3">
              <h2 className="hud mb-2 px-1">Theo chi nhánh</h2>
              <MetricTable
                rows={r.byBranch.map((b) => ({ key: b.id, label: b.name, sub: `${b.sites} mục tiêu`, m: b }))}
                firstCol="Chi nhánh"
                onPick={(id) => {
                  setUnit(id);
                  setSite('');
                }}
              />
            </div>

            <div className="glass mb-4 overflow-x-auto p-3">
              <h2 className="hud mb-2 px-1">Theo mục tiêu (thiếu người nhiều nhất trước)</h2>
              <MetricTable
                rows={r.bySite
                  .slice(0, siteLimit)
                  .map((s) => ({ key: s.id, label: s.name, sub: `${s.code} · ${s.branchName}`, m: s }))}
                firstCol="Mục tiêu"
                onPick={(id) => setSite(id)}
                link={(id) => `/quan-tri/bang-truc-ca?site=${id}`}
              />
              {r.bySite.length > siteLimit ? (
                <button className="btn mt-2" onClick={() => setSiteLimit((n) => n + SITE_PAGE * 2)}>
                  Xem thêm ({r.bySite.length - siteLimit} mục tiêu)
                </button>
              ) : null}
            </div>

            <div className="glass mb-4 overflow-x-auto p-3">
              <button className="hud mb-2 px-1" onClick={() => setShowDays((v) => !v)}>
                {showDays ? '▾' : '▸'} Chi tiết theo ngày
              </button>
              {showDays ? (
                <MetricTable
                  rows={r.byDay.map((d) => ({
                    key: d.date,
                    label: fmtDate(d.date),
                    sub: d.date > r.today ? 'chưa tới' : d.pending ? `${d.pending} ca chưa chốt` : '',
                    m: d,
                  }))}
                  firstCol="Ngày"
                />
              ) : null}
            </div>
          </>
        ) : null}
      </StateNote>
    </>
  );
}

function DailyChart({ days, today }: { days: Summary['byDay']; today: string }) {
  return (
    <div className="glass mb-4 p-4">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="hud">Tỷ lệ đủ người theo ngày</h2>
        <span className="ml-auto flex flex-wrap gap-3 text-[11px] text-muted">
          <Legend cls="bg-green-600" text="≥ 95%" />
          <Legend cls="bg-amber-500" text="85–95%" />
          <Legend cls="bg-red-600" text="< 85%" />
          <span>▲ thủng vị trí · ◆ điều động</span>
        </span>
      </div>
      <div className="overflow-x-auto">
        <div
          className="flex h-40 min-w-full items-end gap-[3px]"
          style={{ width: Math.max(days.length * 22, 0) }}
        >
          {days.map((d) => {
            const pct = d.rate === null ? 0 : Math.round(d.rate * 100);
            const title = [
              fmtDate(d.date),
              d.rate === null ? 'Không có định biên / chưa tới' : `Đủ người ${fmtPct(d.rate)}`,
              `${d.filled}/${d.required} lượt người`,
              d.shortSlots ? `${d.shortSlots} ca thiếu` : '',
              d.gapAlerts ? `${d.gapAlerts} lần thủng vị trí` : '',
              d.dispatches ? `${d.dispatches} lệnh điều động` : '',
              d.pending ? `${d.pending} ca chưa chốt` : '',
            ]
              .filter(Boolean)
              .join('\n');
            return (
              <div
                key={d.date}
                className="flex h-full min-w-[19px] flex-1 flex-col items-center"
                title={title}
              >
                <div className="flex h-4 items-end gap-px text-[9px] leading-none">
                  {d.gapAlerts ? <span className="text-red-600">▲</span> : null}
                  {d.dispatches ? <span className="text-sky-600">◆</span> : null}
                </div>
                <div className="relative flex w-full flex-1 items-end bg-track/60">
                  {d.rate !== null ? (
                    <i
                      className={`block w-full ${rateTone(d.rate).bar} ${d.pending ? 'opacity-50' : ''}`}
                      style={{ height: `${Math.max(pct, 2)}%` }}
                    />
                  ) : null}
                </div>
                <div
                  className={`mt-1 font-mono text-[10px] ${d.date === today ? 'font-bold text-ink' : 'text-faint'}`}
                >
                  {d.date.slice(8)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Legend({ cls, text }: { cls: string; text: string }) {
  return (
    <span className="flex items-center gap-1">
      <i className={`inline-block h-2.5 w-2.5 ${cls}`} />
      {text}
    </span>
  );
}

type TableRow = { key: string; label: string; sub?: string; m: Metrics };

function MetricTable({
  rows,
  firstCol,
  onPick,
  link,
}: {
  rows: TableRow[];
  firstCol: string;
  onPick?: (id: string) => void;
  link?: (id: string) => string;
}) {
  return (
    <table className="w-full text-[13px]">
      <thead>
        <tr>
          <th className="th">{firstCol}</th>
          <th className="th text-right">Đủ người</th>
          <th className="th text-right" title="Lượt người có mặt / lượt người theo định biên">
            Có mặt / Định biên
          </th>
          <th className="th text-right">Ca thiếu</th>
          <th className="th text-right">Thủng vị trí</th>
          <th className="th text-right">Điều động</th>
          <th className="th text-right">Công</th>
          <th className="th text-right">Vắng</th>
          <th className="th text-right">Muộn</th>
          <th className="th text-right">Phép</th>
          <th className="th text-right" title="Thiếu chấm vào hoặc ra">
            Thiếu chấm
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? <EmptyRow colSpan={11} text="Không có dữ liệu trong phạm vi đã chọn." /> : null}
        {rows.map(({ key, label, sub, m }) => {
          const tone = rateTone(m.rate);
          return (
            <tr key={key}>
              <td className="td min-w-[170px]">
                {onPick ? (
                  <button className="text-left font-semibold hover:underline" onClick={() => onPick(key)}>
                    {label}
                  </button>
                ) : (
                  <span className="font-semibold">{label}</span>
                )}
                {sub ? <div className="text-[11.5px] text-muted">{sub}</div> : null}
                {link ? (
                  <Link href={link(key)} className="text-[11.5px] text-muted underline">
                    Bảng trực ca
                  </Link>
                ) : null}
              </td>
              <td className={`td text-right font-mono font-bold ${tone.text}`}>{fmtPct(m.rate)}</td>
              <td className="td text-right font-mono">
                {m.required ? `${fmtNum(m.filled)}/${fmtNum(m.required)}` : '–'}
              </td>
              <td className="td text-right font-mono">{m.shortSlots || '–'}</td>
              <td className="td text-right font-mono">
                {m.gapAlerts ? `${m.gapAlerts} · ${fmtHours(m.gapMinutes)}` : '–'}
              </td>
              <td className="td text-right font-mono">
                {m.dispatches || '–'}
                {m.staffRequests ? <span className="text-muted"> ({m.staffRequests} xin)</span> : null}
              </td>
              <td className="td text-right font-mono">{fmtNum(m.workUnits)}</td>
              <td className="td text-right font-mono">{m.absent || '–'}</td>
              <td className="td text-right font-mono">{m.late || '–'}</td>
              <td className="td text-right font-mono">{m.leave || '–'}</td>
              <td className="td text-right font-mono">{m.missing || '–'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
