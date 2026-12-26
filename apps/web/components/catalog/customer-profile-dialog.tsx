'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { FIELD_DATA_TYPE_LABEL, type FieldDataType } from '@bvsv/shared';
import { apiFetch } from '../../lib/auth';
import { sendJson } from '../../lib/use-api';
import { Field, FormActions, FormError, Modal } from '../form';
import { ReminderPanel } from '../reminders/reminder-panel';

export type FieldType = {
  id: string;
  code: string;
  label: string;
  dataType: FieldDataType;
  remindable: boolean;
  defaultRepeat: 'none' | 'yearly';
  defaultLeadDays: number;
  defaultLeadHours: number;
  showAge: boolean;
  sortOrder: number;
  isActive: boolean;
};
type Row = {
  key: string;
  id?: string;
  typeId: string;
  label: string;
  value: string;
  remind: boolean;
  remindRepeat: 'none' | 'yearly';
  remindLeadDays: number;
  remindLeadHours: number;
};
type Loaded = {
  fields: {
    id: string;
    typeId: string;
    label: string | null;
    value: string;
    remind: boolean;
    remindRepeat: 'none' | 'yearly';
    remindLeadDays: number;
    remindLeadHours: number;
  }[];
};

let seq = 0;
const nextKey = () => `n${++seq}`;
const num = (v: string, max: number) => Math.max(0, Math.min(max, Number(v) || 0));

/** Ngày hồ sơ "YYYY-MM-DD" hoặc "MM-DD": ba ô ngày, tháng, năm (năm có thể trống). */
function DateParts({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const full = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const md = /^(\d{2})-(\d{2})$/.exec(value);
  const [y, m, d] = full ? [full[1]!, full[2]!, full[3]!] : md ? ['', md[1]!, md[2]!] : ['', '', ''];
  const [parts, setParts] = useState({ d: d.replace(/^0/, ''), m: m.replace(/^0/, ''), y });
  const emit = (p: { d: string; m: string; y: string }) => {
    setParts(p);
    const dd = p.d.padStart(2, '0');
    const mm = p.m.padStart(2, '0');
    onChange(p.d && p.m ? (p.y ? `${p.y}-${mm}-${dd}` : `${mm}-${dd}`) : '');
  };
  const cls = 'input w-full';
  return (
    <div className="grid grid-cols-3 gap-2">
      <input
        className={cls}
        type="number"
        min={1}
        max={31}
        placeholder="Ngày"
        value={parts.d}
        onChange={(e) => emit({ ...parts, d: e.target.value })}
      />
      <input
        className={cls}
        type="number"
        min={1}
        max={12}
        placeholder="Tháng"
        value={parts.m}
        onChange={(e) => emit({ ...parts, m: e.target.value })}
      />
      <input
        className={cls}
        type="number"
        min={1900}
        max={2100}
        placeholder="Năm (nếu biết)"
        value={parts.y}
        onChange={(e) => emit({ ...parts, y: e.target.value })}
      />
    </div>
  );
}

function ValueInput({ type, row, set }: { type: FieldType; row: Row; set: (p: Partial<Row>) => void }) {
  if (type.dataType === 'date') return <DateParts value={row.value} onChange={(v) => set({ value: v })} />;
  if (type.dataType === 'longtext')
    return (
      <textarea
        className="input w-full"
        rows={3}
        maxLength={1000}
        value={row.value}
        onChange={(e) => set({ value: e.target.value })}
      />
    );
  const html =
    type.dataType === 'number'
      ? 'number'
      : type.dataType === 'email'
        ? 'email'
        : type.dataType === 'url'
          ? 'url'
          : 'text';
  return (
    <input
      className="input w-full"
      type={html}
      maxLength={1000}
      value={row.value}
      onChange={(e) => set({ value: e.target.value })}
    />
  );
}

/** Hồ sơ khách hàng dạng động: chọn loại trường, nhập giá trị, trường kiểu ngày bật nhắc lịch riêng. Dưới là các việc nhắc của khách. */
export function CustomerProfileDialog({
  customer,
  canWrite,
  onClose,
}: {
  customer: { id: string; name: string };
  canWrite: boolean;
  onClose: () => void;
}) {
  const [types, setTypes] = useState<FieldType[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [adding, setAdding] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [rev, setRev] = useState(0);

  const load = async () => {
    const [t, p] = await Promise.all([
      apiFetch('/api/customer-field-types'),
      apiFetch(`/api/customers/${customer.id}/profile`),
    ]);
    if (!t.ok || !p.ok) return setErr('Không tải được hồ sơ');
    setTypes((await t.json()) as FieldType[]);
    const j = (await p.json()) as Loaded;
    setRows(
      j.fields.map((f) => ({
        key: f.id,
        id: f.id,
        typeId: f.typeId,
        label: f.label ?? '',
        value: f.value,
        remind: f.remind,
        remindRepeat: f.remindRepeat,
        remindLeadDays: f.remindLeadDays,
        remindLeadHours: f.remindLeadHours,
      })),
    );
  };
  useEffect(() => {
    void load();
  }, [customer.id]);

  const typeOf = (id: string) => types.find((t) => t.id === id);
  const patch = (key: string, p: Partial<Row>) =>
    setRows((x) => x.map((r) => (r.key === key ? { ...r, ...p } : r)));

  function add(typeId: string) {
    const t = typeOf(typeId);
    if (!t) return;
    setRows((x) => [
      ...x,
      {
        key: nextKey(),
        typeId,
        label: '',
        value: '',
        remind: t.remindable,
        remindRepeat: t.defaultRepeat,
        remindLeadDays: t.defaultLeadDays,
        remindLeadHours: t.defaultLeadHours,
      },
    ]);
    setAdding('');
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setSaved(false);
    const error = await sendJson('PUT', `/api/customers/${customer.id}/profile`, {
      fields: rows
        .filter((r) => r.value.trim())
        .map((r) => ({
          id: r.id,
          typeId: r.typeId,
          label: r.label.trim() || null,
          value: r.value.trim(),
          remind: r.remind,
          remindRepeat: r.remindRepeat,
          remindLeadDays: r.remindLeadDays,
          remindLeadHours: r.remindLeadHours,
        })),
    });
    setBusy(false);
    if (error) return setErr(error);
    setSaved(true);
    setRev((n) => n + 1);
    void load();
  }

  const usable = types.filter((t) => t.isActive);

  return (
    <Modal title={`Hồ sơ: ${customer.name}`} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        {rows.length === 0 ? (
          <p className="text-muted">Chưa có thông tin nào. Chọn loại trường bên dưới để thêm.</p>
        ) : null}
        {rows.map((r) => {
          const t = typeOf(r.typeId);
          if (!t) return null;
          return (
            <div key={r.key} className="space-y-2 rounded border border-slate-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <b>{t.label}</b>
                {canWrite ? (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))}
                  >
                    Xóa
                  </button>
                ) : null}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Của ai / ghi chú ngắn"
                  hint="Vd. Giám đốc, Kế toán trưởng. Để trống nếu không cần."
                >
                  <input
                    className="input w-full"
                    maxLength={191}
                    value={r.label}
                    onChange={(e) => patch(r.key, { label: e.target.value })}
                  />
                </Field>
                <Field label="Chi tiết">
                  <ValueInput type={t} row={r} set={(p) => patch(r.key, p)} />
                </Field>
              </div>
              {t.remindable ? (
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[14px]">
                    <input
                      type="checkbox"
                      checked={r.remind}
                      onChange={(e) => patch(r.key, { remind: e.target.checked })}
                    />
                    Nhắc lịch cho trường này
                  </label>
                  {r.remind ? (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field label="Lặp lại">
                        <select
                          className="input w-full"
                          value={r.remindRepeat}
                          onChange={(e) =>
                            patch(r.key, { remindRepeat: e.target.value as 'none' | 'yearly' })
                          }
                        >
                          <option value="none">Một lần</option>
                          <option value="yearly">Hằng năm</option>
                        </select>
                      </Field>
                      <Field label="Nhắc trước (ngày)">
                        <input
                          type="number"
                          min={0}
                          max={365}
                          className="input w-full"
                          value={r.remindLeadDays}
                          onChange={(e) => patch(r.key, { remindLeadDays: num(e.target.value, 365) })}
                        />
                      </Field>
                      <Field label="Nhắc trước (giờ)">
                        <input
                          type="number"
                          min={0}
                          max={23}
                          className="input w-full"
                          value={r.remindLeadHours}
                          onChange={(e) => patch(r.key, { remindLeadHours: num(e.target.value, 23) })}
                        />
                      </Field>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
        {canWrite ? (
          <div className="flex items-center gap-2">
            <select className="input" value={adding} onChange={(e) => add(e.target.value)}>
              <option value="">+ Thêm trường…</option>
              {usable.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} ({FIELD_DATA_TYPE_LABEL[t.dataType]})
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <p className="text-[13px] text-muted">
          Trường kiểu ngày bật “Nhắc lịch” thì đến giờ hệ thống nhắc lúc 08:00 (giờ Việt Nam) trừ đi số ngày,
          giờ nhắc trước, gửi tới admin và những người cấu hình nhận nhắc việc. Admin thêm hoặc sửa loại
          trường ở trang Nhắc việc.
        </p>
        <FormError text={err} />
        {saved ? <p className="text-[14px]">Đã lưu hồ sơ.</p> : null}
        {canWrite ? <FormActions busy={busy} onCancel={onClose} /> : null}
      </form>
      <h3 className="mb-2 mt-6 text-base font-semibold">Việc nhắc của khách hàng</h3>
      <ReminderPanel key={rev} customer={customer} canWrite={canWrite} />
    </Modal>
  );
}
