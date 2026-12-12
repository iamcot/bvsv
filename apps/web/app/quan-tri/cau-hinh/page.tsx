'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { LetterSettingsCard } from '../../../components/letter-settings-card';
import { PageHeader, StateNote } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';
import { RULE_FIELDS, type Rules } from '../../../lib/rules';
import { Select } from '../../../components/select';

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
    <div className="glass mb-4 space-y-2 p-4 lg:p-5">
      <label className="block text-[14px] font-semibold">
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
        <div key={i} className="flex flex-wrap items-end gap-2 text-[14px]">
          <span className="w-14 pb-2 text-xs text-muted">Cấp {i + 1}</span>
          <Select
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
          </Select>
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
        <p role="alert" className="text-[14px] text-red-700">
          {err}
        </p>
      ) : null}
    </div>
  );
}

function RulesCard() {
  const rules = useApi<Rules>('/api/rules');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const val = (k: keyof Rules) => draft[k] ?? String(rules.data?.[k] ?? '');

  async function save() {
    const body = Object.fromEntries(RULE_FIELDS.map((f) => [f.key, Number(val(f.key))]));
    const e = await sendJson('PUT', '/api/rules', body);
    setErr(e ?? '');
    setOk(!e);
    if (!e) {
      setDraft({});
      rules.reload();
    }
  }

  return (
    <StateNote loading={rules.loading && !rules.data} error={rules.error}>
      <div className="glass max-w-xl space-y-4 p-4 lg:p-5">
        {RULE_FIELDS.map((f) => (
          <label key={f.key} className="block text-[14px] font-semibold">
            {f.label}
            <input
              className="input mt-1 font-normal"
              inputMode="numeric"
              value={val(f.key)}
              onChange={(e) => {
                setDraft((d) => ({ ...d, [f.key]: e.target.value }));
                setOk(false);
              }}
            />
            <span className="mt-1 block text-xs font-normal text-muted">
              {f.hint} (từ {f.min} đến {f.max} {f.unit})
            </span>
          </label>
        ))}
        <div className="flex items-center gap-3">
          <button className="btn btn-accent" onClick={() => void save()}>
            Lưu quy tắc
          </button>
          {ok ? <span className="text-xs text-green-700">Đã lưu</span> : null}
        </div>
        {err ? (
          <p role="alert" className="text-[14px] text-red-700">
            {err}
          </p>
        ) : null}
      </div>
    </StateNote>
  );
}

export default function SettingsPage() {
  const { can } = useAuth();
  // ?tab=quy-tac | quy-trinh: mục menu tương ứng chỉ mở phần của nó; không có tab thì hiện đủ.
  const tab = useSearchParams().get('tab');
  const flows = useApi<Flow[]>(can('rules.write') ? '/api/approval-flows' : null);

  return (
    <>
      <PageHeader
        title="Cấu hình quy tắc"
        sub="Quy tắc áp dụng ngay cho mọi lượt chấm và đơn mới; mỗi lần đổi đều ghi nhật ký."
      />
      {can('rules.write') ? (
        <>
          {tab !== 'quy-trinh' ? (
            <section className="mb-6">
              <h2 className="mb-2 text-base font-semibold">Quy tắc chung</h2>
              <p className="mb-3 max-w-xl text-[14px] text-faint">
                Khung giờ chấm vào/ra và giờ khóa công đặt riêng cho từng ca ở trang Mẫu ca. Dung sai mới áp
                dụng khi công ngày được tính lại (lượt chấm mới, khóa công, duyệt đơn); công đã khóa không
                đổi.
              </p>
              <RulesCard />
            </section>
          ) : null}
          {tab !== 'quy-tac' ? (
            <section className="mb-6">
              <h2 className="mb-2 text-base font-semibold">Luồng duyệt đơn giải trình</h2>
              <p className="mb-3 max-w-xl text-[14px] text-faint">
                Mặc định: HC chi nhánh duyệt; thêm Trưởng phòng HC khi đơn lập quá 3 ngày sau ngày công. Admin
                duyệt thay được mọi cấp; người lập không tự duyệt.
              </p>
              <StateNote loading={flows.loading && !flows.data} error={flows.error}>
                <div className="max-w-xl">
                  {(flows.data ?? []).map((fl) => (
                    <FlowCard key={fl.id} flow={fl} onSaved={flows.reload} />
                  ))}
                  <h3 className="mt-4 mb-2 text-base font-semibold">Thêm luồng mới</h3>
                  <FlowCard key={`new-${flows.data?.length ?? 0}`} flow={null} onSaved={flows.reload} />
                </div>
              </StateNote>
            </section>
          ) : null}
          {!tab ? (
            <section className="mb-6">
              <h2 className="mb-2 text-base font-semibold">Mẫu lệnh điều động</h2>
              <p className="mb-3 max-w-xl text-[14px] text-faint">
                Dùng cho bản xem và bản PDF in ký. Ảnh nhân sự lấy từ hồ sơ (Nhân sự → Sửa → Ảnh chân dung).
              </p>
              <LetterSettingsCard />
            </section>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-muted">Bạn không có quyền xem cấu hình quy tắc.</p>
      )}
    </>
  );
}
