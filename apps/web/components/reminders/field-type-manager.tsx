'use client';

import { useState, type FormEvent } from 'react';
import { FIELD_DATA_TYPES, FIELD_DATA_TYPE_LABEL, type FieldDataType } from '@bvsv/shared';
import { sendJson, useApi } from '../../lib/use-api';
import { Field, FormActions, FormError, Modal } from '../form';
import { Pill } from '../ui';
import type { FieldType } from '../catalog/customer-profile-dialog';

function TypeForm({
  type,
  onClose,
  onSaved,
}: {
  type?: FieldType;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [code, setCode] = useState(type?.code ?? '');
  const [label, setLabel] = useState(type?.label ?? '');
  const [dataType, setDataType] = useState<FieldDataType>(type?.dataType ?? 'text');
  const [remindable, setRemindable] = useState(type?.remindable ?? false);
  const [repeat, setRepeat] = useState<'none' | 'yearly'>(type?.defaultRepeat ?? 'none');
  const [days, setDays] = useState(type?.defaultLeadDays ?? 0);
  const [hours, setHours] = useState(type?.defaultLeadHours ?? 0);
  const [showAge, setShowAge] = useState(type?.showAge ?? false);
  const [sort, setSort] = useState(type?.sortOrder ?? 100);
  const [active, setActive] = useState(type?.isActive ?? true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const isDate = dataType === 'date';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = {
      code,
      label,
      dataType,
      remindable: isDate && remindable,
      defaultRepeat: repeat,
      defaultLeadDays: days,
      defaultLeadHours: hours,
      showAge: isDate && showAge,
      sortOrder: sort,
      isActive: active,
    };
    const error = type
      ? await sendJson('PUT', `/api/customer-field-types/${type.id}`, body)
      : await sendJson('POST', '/api/customer-field-types', body);
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
    onClose();
  }
  const num = (v: string, max: number) => Math.max(0, Math.min(max, Number(v) || 0));

  return (
    <Modal title={type ? 'Sửa loại trường' : 'Thêm loại trường'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Tên hiển thị" full>
          <input
            className="input w-full"
            value={label}
            maxLength={100}
            required
            onChange={(e) => setLabel(e.target.value)}
          />
        </Field>
        <Field label="Mã" hint="Chữ thường, số, gạch dưới. Không đổi được khi đã có dữ liệu.">
          <input
            className="input w-full"
            value={code}
            maxLength={32}
            required
            onChange={(e) => setCode(e.target.value)}
          />
        </Field>
        <Field label="Kiểu dữ liệu">
          <select
            className="input w-full"
            value={dataType}
            onChange={(e) => setDataType(e.target.value as FieldDataType)}
          >
            {FIELD_DATA_TYPES.map((t) => (
              <option key={t} value={t}>
                {FIELD_DATA_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </Field>
        {isDate ? (
          <>
            <label className="flex items-center gap-2 text-[14px] sm:col-span-2">
              <input type="checkbox" checked={remindable} onChange={(e) => setRemindable(e.target.checked)} />
              Cho phép nhắc lịch (mặc định bật khi thêm trường này)
            </label>
            {remindable ? (
              <>
                <Field label="Lặp lại mặc định">
                  <select
                    className="input w-full"
                    value={repeat}
                    onChange={(e) => setRepeat(e.target.value as 'none' | 'yearly')}
                  >
                    <option value="none">Một lần</option>
                    <option value="yearly">Hằng năm</option>
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Nhắc trước (ngày)">
                    <input
                      type="number"
                      min={0}
                      max={365}
                      className="input w-full"
                      value={days}
                      onChange={(e) => setDays(num(e.target.value, 365))}
                    />
                  </Field>
                  <Field label="Nhắc trước (giờ)">
                    <input
                      type="number"
                      min={0}
                      max={23}
                      className="input w-full"
                      value={hours}
                      onChange={(e) => setHours(num(e.target.value, 23))}
                    />
                  </Field>
                </div>
              </>
            ) : null}
            <label className="flex items-center gap-2 text-[14px] sm:col-span-2">
              <input type="checkbox" checked={showAge} onChange={(e) => setShowAge(e.target.checked)} />
              Ghi kèm tuổi / số năm trong thông báo (khi biết năm)
            </label>
          </>
        ) : null}
        <Field label="Thứ tự hiển thị">
          <input
            type="number"
            className="input w-full"
            value={sort}
            onChange={(e) => setSort(Number(e.target.value) || 0)}
          />
        </Field>
        <label className="flex items-center gap-2 self-end text-[14px]">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Đang dùng
        </label>
        <FormError text={err} />
        <FormActions busy={busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

/** Admin quản lý các loại trường của hồ sơ khách hàng. */
export function FieldTypeManager() {
  const { data, reload } = useApi<FieldType[]>('/api/customer-field-types');
  const [edit, setEdit] = useState<FieldType | 'new' | null>(null);
  const [err, setErr] = useState('');

  async function remove(t: FieldType) {
    if (!window.confirm(`Xóa loại trường “${t.label}”?`)) return;
    setErr((await sendJson('DELETE', `/api/customer-field-types/${t.id}`)) ?? '');
    reload();
  }

  return (
    <section className="glass mb-4 space-y-2 p-4 lg:p-5">
      <div className="flex items-center gap-2">
        <h2 className="text-base font-semibold">Loại trường hồ sơ khách hàng</h2>
        <button className="btn btn-accent ml-auto" onClick={() => setEdit('new')}>
          + Thêm loại
        </button>
      </div>
      {err ? (
        <p role="alert" className="text-[14px] text-red-700">
          {err}
        </p>
      ) : null}
      <ul className="divide-y divide-slate-200/60">
        {(data ?? []).map((t) => (
          <li
            key={t.id}
            className={`flex flex-wrap items-center gap-2 py-2 ${t.isActive ? '' : 'opacity-60'}`}
          >
            <span className="font-semibold">{t.label}</span>
            <Pill cls="p-warn">{FIELD_DATA_TYPE_LABEL[t.dataType]}</Pill>
            {t.remindable ? <Pill cls="p-ok">Nhắc lịch</Pill> : null}
            {!t.isActive ? <Pill cls="p-bad">Ẩn</Pill> : null}
            <span className="ml-auto flex gap-1">
              <button className="btn" onClick={() => setEdit(t)}>
                Sửa
              </button>
              <button className="btn" onClick={() => void remove(t)}>
                Xóa
              </button>
            </span>
          </li>
        ))}
      </ul>
      {edit ? (
        <TypeForm type={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} onSaved={reload} />
      ) : null}
    </section>
  );
}
