'use client';

import { Pencil, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { HolidaysPanel } from '../../../components/holidays-panel';
import { DataTable } from '../../../components/data-table';
import { Field, FormActions, FormError, Modal } from '../../../components/form';
import { PageHeader, Pill, StateNote, useActionError } from '../../../components/ui';
import { SHIFT_KINDS, shiftKindLabel } from '../../../lib/shift-kinds';
import { sendJson, useApi } from '../../../lib/use-api';

type Shift = {
  id: string;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  paidHours: string;
  workUnits: string;
  checkinFrom: string;
  checkinTo: string;
  checkoutFrom: string;
  checkoutTo: string;
  isActive: boolean;
  kind?: string;
};

const num = (s: string) => String(Number(s)).replace('.', ',');
const EMPTY = {
  code: '',
  name: '',
  startTime: '07:00',
  endTime: '19:00',
  paidHours: '12',
  workUnits: '1',
  checkinFrom: '06:00',
  checkinTo: '08:00',
  checkoutFrom: '18:00',
  checkoutTo: '22:00',
  kind: 'special',
};

export default function ShiftsPage() {
  const { can } = useAuth();
  const { data, error, loading, reload } = useApi<Shift[]>('/api/shift-templates');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Shift | null>(null);
  const [f, setF] = useState(EMPTY);
  const [formErr, setFormErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [rowErr, setRowErr] = useActionError();
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  function openCreate() {
    setEditing(null);
    setF(EMPTY);
    setFormErr('');
    setOpen(true);
  }
  function openEdit(sh: Shift) {
    setEditing(sh);
    setF({
      code: sh.code,
      name: sh.name,
      startTime: sh.startTime,
      endTime: sh.endTime,
      paidHours: String(Number(sh.paidHours)),
      workUnits: String(Number(sh.workUnits)),
      checkinFrom: sh.checkinFrom,
      checkinTo: sh.checkinTo,
      checkoutFrom: sh.checkoutFrom,
      checkoutTo: sh.checkoutTo,
      kind: sh.kind ?? 'special',
    });
    setFormErr('');
    setOpen(true);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { code, ...rest } = f;
    const body = { ...rest, paidHours: Number(f.paidHours), workUnits: Number(f.workUnits) };
    const err = editing
      ? await sendJson('PATCH', `/api/shift-templates/${editing.id}`, body)
      : await sendJson('POST', '/api/shift-templates', { code, ...body });
    setBusy(false);
    if (err) return setFormErr(err);
    setOpen(false);
    reload();
  }

  async function toggle(sh: Shift) {
    if (
      sh.isActive &&
      !window.confirm(
        `Ngừng dùng ca "${sh.name}"? Ca đã phân vẫn giữ nguyên, chỉ không chọn được cho phân ca mới.`,
      )
    )
      return;
    const err = await sendJson('PATCH', `/api/shift-templates/${sh.id}`, { isActive: !sh.isActive });
    setRowErr(err ?? '');
    if (!err) reload();
  }

  const field = (k: keyof typeof EMPTY, label: string, props: Record<string, string | boolean> = {}) => (
    <Field label={label}>
      <input className="input" value={f[k]} onChange={set(k)} required {...props} />
    </Field>
  );

  return (
    <>
      <PageHeader
        title="Mẫu ca"
        sub="Khung giờ chấm cài theo ca (ví dụ 6h–8h, 17h–22h), không phải khung khóa. Ca qua đêm tính theo ngày bắt đầu ca."
        actions={
          can('shifts.write') ? (
            <button className="btn btn-accent" onClick={openCreate}>
              <Plus size={15} /> Thêm mẫu ca
            </button>
          ) : null
        }
      />
      {open ? (
        <Modal
          title={editing ? `Sửa mẫu ca · ${editing.code}` : 'Thêm mẫu ca'}
          onClose={() => setOpen(false)}
          wide
        >
          <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
            {field('code', 'Mã ca', { maxLength: '32', disabled: !!editing })}
            {field('name', 'Tên ca', { maxLength: '100' })}
            {field('startTime', 'Giờ vào (HH:mm)', { pattern: '\\d{2}:\\d{2}' })}
            {field('endTime', 'Giờ ra (HH:mm)', { pattern: '\\d{2}:\\d{2}' })}
            {field('checkinFrom', 'Chấm vào từ', { pattern: '\\d{2}:\\d{2}' })}
            {field('checkinTo', 'Chấm vào đến', { pattern: '\\d{2}:\\d{2}' })}
            {field('checkoutFrom', 'Chấm ra từ', { pattern: '\\d{2}:\\d{2}' })}
            {field('checkoutTo', 'Chấm ra đến', { pattern: '\\d{2}:\\d{2}' })}
            {field('paidHours', 'Giờ tính lương', { inputMode: 'decimal' })}
            {field('workUnits', 'Số công', { inputMode: 'decimal' })}
            <Field label="Loại hình ca" hint="Theo đề án: để thống kê và báo cáo theo loại ca.">
              <select className="input" value={f.kind} onChange={set('kind')}>
                {Object.entries(SHIFT_KINDS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <FormError text={formErr} />
            <FormActions busy={busy} onCancel={() => setOpen(false)} submit={editing ? 'Lưu' : 'Tạo'} />
          </form>
        </Modal>
      ) : null}
      {rowErr ? <FormError text={rowErr} /> : null}
      <StateNote loading={loading} error={error}>
        <div className="mb-4">
          <DataTable
            rows={data ?? []}
            rowKey={(s) => s.id}
            columns={[
              {
                key: 'code',
                header: 'Mã',
                cell: (s) => s.code,
                sort: (s) => s.code,
                className: ' text-xs',
              },
              {
                key: 'name',
                header: 'Tên ca',
                cell: (s) => s.name,
                sort: (s) => s.name,
                className: 'font-semibold',
              },
              {
                key: 'kind',
                header: 'Loại hình',
                cell: (s) => shiftKindLabel(s.kind),
                sort: (s) => s.kind ?? '',
                className: 'text-xs whitespace-nowrap',
              },
              {
                key: 'time',
                header: 'Giờ ca',
                cell: (s) => `${s.startTime}–${s.endTime}${s.crossesMidnight ? ' (qua đêm)' : ''}`,
                sort: (s) => s.startTime,
                className: ' text-xs whitespace-nowrap',
              },
              {
                key: 'window',
                header: 'Khung giờ chấm',
                cell: (s) => `${s.checkinFrom}–${s.checkinTo} vào · ${s.checkoutFrom}–${s.checkoutTo} ra`,
                className: ' text-xs',
              },
              { key: 'hours', header: 'Giờ', cell: (s) => num(s.paidHours), className: '' },
              { key: 'units', header: 'Công', cell: (s) => num(s.workUnits), className: '' },
              {
                key: 'st',
                header: 'Trạng thái',
                cell: (s) => (
                  <Pill cls={s.isActive ? 'p-ok' : 'p-idle'}>{s.isActive ? 'Đang dùng' : 'Ngừng'}</Pill>
                ),
              },
              ...(can('shifts.write')
                ? [
                    {
                      key: 'act',
                      header: '',
                      cell: (s: Shift) => (
                        <span className="flex gap-1 whitespace-nowrap">
                          <button
                            className="btn !px-2 !py-1"
                            onClick={() => openEdit(s)}
                            aria-label={`Sửa ${s.name}`}
                          >
                            <Pencil size={13} />
                          </button>
                          <button className="btn !px-2 !py-1" onClick={() => void toggle(s)}>
                            {s.isActive ? 'Ngừng dùng' : 'Dùng lại'}
                          </button>
                        </span>
                      ),
                    },
                  ]
                : []),
            ]}
            empty="Chưa có mẫu ca nào."
          />
        </div>
      </StateNote>
      <HolidaysPanel />
    </>
  );
}
