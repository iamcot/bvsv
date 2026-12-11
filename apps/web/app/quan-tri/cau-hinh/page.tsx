'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { PageHeader, StateNote } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';

type Step = { role: string; ifAgeDaysOver?: number };
type Flow = { id: string; name: string; conditions: { types?: string[] }; steps: Step[] };

const ROLES: [string, string][] = [
  ['hr_branch', 'HC chi nhánh'],
  ['hr_head', 'Trưởng phòng HC'],
  ['leadership', 'Ban lãnh đạo'],
];

function FlowCard({ flow, onSaved }: { flow: Flow | null; onSaved: () => void }) {
  const [name, setName] = useState(flow?.name ?? '');
  const [steps, setSteps] = useState<Step[]>(flow?.steps ?? [{ role: 'hr_branch' }]);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const patch = (i: number, p: Partial<Step>) => {
    setOk(false);
    setSteps((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  };

  async function save() {
    const e = await sendJson(
      flow ? 'PUT' : 'POST',
      flow ? `/api/approval-flows/${flow.id}` : '/api/approval-flows',
      { name: name.trim(), types: flow?.conditions.types ?? [], steps },
    );
    setErr(e ?? '');
    setOk(!e);
    if (!e) onSaved();
  }

  return (
    <div className="glass mb-3 space-y-2 p-3.5">
      <label className="block text-[13px] font-semibold">
        Tên luồng
        <input
          className="input mt-1 font-normal"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setOk(false);
          }}
          maxLength={100}
        />
      </label>
      {steps.map((s, i) => (
        <div key={i} className="flex flex-wrap items-end gap-2 text-[13px]">
          <span className="w-14 pb-2 font-mono text-xs text-muted">Cấp {i + 1}</span>
          <select
            className="input w-auto"
            value={s.role}
            onChange={(e) => patch(i, { role: e.target.value })}
            aria-label={`Vai trò cấp ${i + 1}`}
          >
            {ROLES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1.5">
            chỉ khi lập quá
            <input
              className="input w-16"
              inputMode="numeric"
              value={s.ifAgeDaysOver ?? ''}
              onChange={(e) =>
                patch(i, {
                  ifAgeDaysOver: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0),
                })
              }
            />
            ngày
          </label>
          {steps.length > 1 ? (
            <button
              aria-label="Xóa cấp"
              className="btn !px-2 !py-2"
              onClick={() => {
                setOk(false);
                setSteps((xs) => xs.filter((_, j) => j !== i));
              }}
            >
              <Trash2 size={14} />
            </button>
          ) : null}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {steps.length < 6 ? (
          <button className="btn" onClick={() => setSteps((xs) => [...xs, { role: 'hr_head' }])}>
            <Plus size={14} /> Thêm cấp
          </button>
        ) : null}
        <button className="btn btn-accent" disabled={!name.trim()} onClick={() => void save()}>
          {flow ? 'Lưu' : 'Tạo luồng'}
        </button>
        {ok ? <span className="text-xs text-green-700">Đã lưu</span> : null}
      </div>
      {err ? (
        <p role="alert" className="text-[13px] text-red-700">
          {err}
        </p>
      ) : null}
    </div>
  );
}

export default function SettingsPage() {
  const { can } = useAuth();
  const flows = useApi<Flow[]>(can('rules.write') ? '/api/approval-flows' : null);
  const [saved, setSaved] = useState(false);
  const [lockHour, setLockHour] = useState('09:00');
  const [gps, setGps] = useState(true);
  const [facePct, setFacePct] = useState('0.80');
  const touch =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v);
      setSaved(false);
    };

  return (
    <>
      <PageHeader
        title="Cấu hình quy tắc"
        sub="Luồng duyệt đơn giải trình lưu thật. Các quy tắc khác bên dưới là minh họa, chưa lưu."
      />
      {can('rules.write') ? (
        <section className="mb-6">
          <h2 className="hud mb-2">Luồng duyệt đơn giải trình</h2>
          <p className="mb-2 max-w-xl text-xs text-muted">
            Mặc định: HC chi nhánh duyệt; thêm Trưởng phòng HC khi đơn lập quá 3 ngày sau ngày công. Admin
            duyệt thay được mọi cấp; người lập không tự duyệt.
          </p>
          <StateNote loading={flows.loading && !flows.data} error={flows.error}>
            <div className="max-w-xl">
              {(flows.data ?? []).map((fl) => (
                <FlowCard key={fl.id} flow={fl} onSaved={flows.reload} />
              ))}
              <h3 className="mt-3 mb-1 text-[13px] font-semibold">Thêm luồng mới</h3>
              <FlowCard key={`new-${flows.data?.length ?? 0}`} flow={null} onSaved={flows.reload} />
            </div>
          </StateNote>
        </section>
      ) : null}

      <h2 className="hud mb-2">Quy tắc khác (minh họa)</h2>
      <div className="glass max-w-xl space-y-4 p-4">
        <label className="block text-[13px] font-semibold">
          Giờ khóa công tự động mỗi ngày
          <input
            className="input mt-1 font-normal"
            value={lockHour}
            onChange={(e) => touch(setLockHour)(e.target.value)}
          />
        </label>
        <label className="block text-[13px] font-semibold">
          Ngưỡng khớp khuôn mặt tối thiểu
          <input
            className="input mt-1 font-normal"
            value={facePct}
            onChange={(e) => touch(setFacePct)(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-[13px] font-semibold">
          <input
            type="checkbox"
            className="accent-brand-600"
            checked={gps}
            onChange={(e) => touch(setGps)(e.target.checked)}
          />{' '}
          Bắt buộc trong bán kính mục tiêu khi chấm
        </label>
        <div className="flex items-center gap-3">
          <button className="btn btn-accent" onClick={() => setSaved(true)}>
            Lưu
          </button>
          {saved ? <span className="text-xs text-green-700">Đã lưu (mô phỏng)</span> : null}
        </div>
      </div>
    </>
  );
}
