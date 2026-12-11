'use client';

import { Lock, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { PageHeader, Pill, StateNote } from '../../../components/ui';
import { apiFetch } from '../../../lib/auth';
import { readError, sendJson, useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';

type Period = {
  id: string;
  orgUnit: { code?: string; name?: string };
  fromDate: string;
  toDate: string;
  status: 'open' | 'draft_closed' | 'closed';
  draftClosedAt: string | null;
  closedAt: string | null;
};
type Unit = { id: string; kind: string; name: string; inScope: boolean };
type Blockers = { unlockedDays: number; pendingRequests: number };

const ST = {
  open: ['Đang mở', 'p-warn'],
  draft_closed: ['Chốt nháp', 'p-gold'],
  closed: ['Đã chốt', 'p-ok'],
} as const;
const fmt = (d: string) => d.split('-').reverse().join('/');

function PeriodCard({ p, canClose, onChanged }: { p: Period; canClose: boolean; onChanged: () => void }) {
  const [err, setErr] = useState('');
  const [blockers, setBlockers] = useState<Blockers | null>(null);
  const [confirm, setConfirm] = useState(false);

  async function act(what: 'draft-close' | 'reopen' | 'close') {
    const e = await sendJson('POST', `/api/timesheet/periods/${p.id}/${what}`);
    setErr(e ?? '');
    setConfirm(false);
    if (!e) onChanged();
  }
  async function check() {
    const r = await loadBlockers(p.id);
    if (typeof r === 'string') setErr(r);
    else {
      setErr('');
      setBlockers(r);
    }
  }

  return (
    <div className="glass kpi p-4">
      <div className="hud">
        {fmt(p.fromDate)} – {fmt(p.toDate)}
      </div>
      <div className="mt-1 text-lg font-bold">{p.orgUnit.name ?? p.orgUnit.code}</div>
      <div className="mt-3 flex items-center gap-2">
        <Pill cls={ST[p.status][1]}>{ST[p.status][0]}</Pill>
        {p.status === 'closed' ? <Lock size={13} className="text-muted" /> : null}
      </div>
      {blockers ? (
        <p className="mt-2 text-xs text-muted">
          Còn {blockers.unlockedDays} ca chưa khóa, {blockers.pendingRequests} đơn chờ duyệt.
        </p>
      ) : null}
      {canClose && p.status !== 'closed' ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn" onClick={() => void check()}>
            Kiểm tra
          </button>
          {p.status === 'open' ? (
            <button className="btn btn-accent" onClick={() => void act('draft-close')}>
              Chốt nháp
            </button>
          ) : null}
          {p.status === 'draft_closed' ? (
            <>
              <button className="btn" onClick={() => void act('reopen')}>
                Mở lại
              </button>
              {confirm ? (
                <button className="btn btn-accent" onClick={() => void act('close')}>
                  Xác nhận chốt chính thức
                </button>
              ) : (
                <button className="btn btn-accent" onClick={() => setConfirm(true)}>
                  Chốt chính thức
                </button>
              )}
            </>
          ) : null}
        </div>
      ) : null}
      {confirm ? (
        <p className="mt-2 text-xs text-red-700">Sau khi chốt chính thức không mở lại được.</p>
      ) : null}
      {err ? (
        <p role="alert" className="mt-2 text-[13px] text-red-700">
          {err}
        </p>
      ) : null}
    </div>
  );
}

async function loadBlockers(id: string): Promise<Blockers | string> {
  const res = await apiFetch(`/api/timesheet/periods/${id}/blockers`);
  return res.ok ? ((await res.json()) as Blockers) : await readError(res);
}

export default function PeriodsPage() {
  const { can } = useAuth();
  const periods = useApi<Period[]>('/api/timesheet/periods');
  const units = useApi<Unit[]>(can('timesheet.close') ? '/api/org-units' : null);
  const [open, setOpen] = useState(false);
  const [orgUnitId, setOrgUnitId] = useState('');
  const [fromDate, setFrom] = useState('');
  const [toDate, setTo] = useState('');
  const [formErr, setFormErr] = useState('');

  async function create(e: FormEvent) {
    e.preventDefault();
    const err = await sendJson('POST', '/api/timesheet/periods', { orgUnitId, fromDate, toDate });
    if (err) return setFormErr(err);
    setFormErr('');
    setOpen(false);
    periods.reload();
  }

  return (
    <>
      <PageHeader
        title="Kỳ công"
        sub="Ngày nào chốt công ngày đó (khóa tự động). Kỳ công là bước tổng hợp: chốt nháp khi mọi ca đã khóa, chốt chính thức khi không còn đơn chờ."
        actions={
          can('timesheet.close') ? (
            <button className="btn btn-accent" onClick={() => setOpen((o) => !o)}>
              <Plus size={15} /> Tạo kỳ công
            </button>
          ) : null
        }
      />
      {open ? (
        <form onSubmit={create} className="glass mb-4 grid gap-2 p-3.5 sm:grid-cols-4">
          <label className="text-[13px]">
            Đơn vị
            <Select
              className="input mt-1"
              value={orgUnitId}
              onChange={(e) => setOrgUnitId(e.target.value)}
              required
            >
              <option value="">Chọn…</option>
              {(units.data ?? [])
                .filter((u) => u.inScope)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </Select>
          </label>
          <label className="text-[13px]">
            Từ ngày
            <input
              type="date"
              className="input mt-1"
              value={fromDate}
              onChange={(e) => setFrom(e.target.value)}
              required
            />
          </label>
          <label className="text-[13px]">
            Đến ngày
            <input
              type="date"
              className="input mt-1"
              value={toDate}
              onChange={(e) => setTo(e.target.value)}
              required
            />
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" className="btn btn-accent">
              Tạo
            </button>
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              Hủy
            </button>
          </div>
          {formErr ? (
            <p role="alert" className="text-[13px] text-red-700 sm:col-span-4">
              {formErr}
            </p>
          ) : null}
        </form>
      ) : null}
      <StateNote loading={periods.loading && !periods.data} error={periods.error}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(periods.data ?? []).map((p) => (
            <PeriodCard key={p.id} p={p} canClose={can('timesheet.close')} onChanged={periods.reload} />
          ))}
        </div>
        {periods.data?.length === 0 ? (
          <div className="glass p-8 text-center text-muted">Chưa có kỳ công nào.</div>
        ) : null}
      </StateNote>
    </>
  );
}
