'use client';

import { useState, type FormEvent } from 'react';
import { HANDOVER_STATUS, type Handover } from '../../lib/handover';
import { sendJson, useApi } from '../../lib/use-api';
import { useAuth } from '../auth-provider';
import { Pill, StateNote } from '../ui';

type Site = { id: string; name: string };
type Shift = { id: string; name: string; startTime: string; endTime: string; isActive: boolean };
const todayVN = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

/** Bàn giao ca: ca trước ghi biên bản (quân số, trang thiết bị, sự việc), ca sau xác nhận nhận ca. */
export function HandoverPanel() {
  const { me } = useAuth();
  const sites = useApi<{ items: Site[] }>('/api/sites?pageSize=200&isActive=true');
  const shifts = useApi<Shift[]>('/api/shift-templates');
  const list = useApi<{ items: Handover[] }>('/api/handovers?pageSize=30');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    siteId: '',
    workDate: todayVN(),
    fromShiftTemplateId: '',
    toShiftTemplateId: '',
    headcountOut: '',
    headcountIn: '',
    equipmentNote: '',
    incidentNote: '',
    summary: '',
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const shiftName = (id: string) => shifts.data?.find((s) => s.id === id)?.name ?? '–';
  const siteName = (id: string, n?: string) => n ?? sites.data?.items.find((s) => s.id === id)?.name ?? '–';
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  async function create(e: FormEvent) {
    e.preventDefault();
    if (f.fromShiftTemplateId === f.toShiftTemplateId) return setErr('Ca giao và ca nhận phải khác nhau.');
    setBusy(true);
    const error = await sendJson('POST', '/api/handovers', {
      siteId: f.siteId,
      workDate: f.workDate,
      fromShiftTemplateId: f.fromShiftTemplateId,
      toShiftTemplateId: f.toShiftTemplateId,
      headcountOut: Number(f.headcountOut),
      headcountIn: Number(f.headcountIn),
      equipmentNote: f.equipmentNote.trim() || null,
      incidentNote: f.incidentNote.trim() || null,
      summary: f.summary.trim() || null,
    });
    setBusy(false);
    if (error) return setErr(error);
    setErr('');
    setOpen(false);
    setF({ ...f, headcountOut: '', headcountIn: '', equipmentNote: '', incidentNote: '', summary: '' });
    list.reload();
  }
  async function confirm(id: string) {
    const error = await sendJson('POST', `/api/handovers/${id}/confirm`);
    if (error) setErr(error);
    list.reload();
  }

  const activeShifts = (shifts.data ?? []).filter((s) => s.isActive);
  return (
    <div className="space-y-3">
      <button className="btn btn-accent w-full" onClick={() => setOpen((o) => !o)}>
        {open ? 'Đóng' : 'Lập biên bản bàn giao ca'}
      </button>
      {err ? (
        <p role="alert" className="rounded-md bg-red-100 px-3 py-2 text-[13px] text-red-800">
          {err}
        </p>
      ) : null}
      {open ? (
        <form onSubmit={create} className="glass space-y-2.5 p-3">
          <label className="block text-[13px]">
            Mục tiêu
            <select className="input mt-1" required value={f.siteId} onChange={set('siteId')}>
              <option value="">Chọn…</option>
              {(sites.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[13px]">
              Ngày
              <input
                type="date"
                required
                className="input mt-1"
                value={f.workDate}
                onChange={set('workDate')}
              />
            </label>
            <span />
            <label className="block text-[13px]">
              Ca giao
              <select
                className="input mt-1"
                required
                value={f.fromShiftTemplateId}
                onChange={set('fromShiftTemplateId')}
              >
                <option value="">Chọn…</option>
                {activeShifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[13px]">
              Ca nhận
              <select
                className="input mt-1"
                required
                value={f.toShiftTemplateId}
                onChange={set('toShiftTemplateId')}
              >
                <option value="">Chọn…</option>
                {activeShifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[13px]">
              Quân số ca giao
              <input
                type="number"
                min={0}
                required
                className="input mt-1"
                value={f.headcountOut}
                onChange={set('headcountOut')}
              />
            </label>
            <label className="block text-[13px]">
              Quân số ca nhận
              <input
                type="number"
                min={0}
                required
                className="input mt-1"
                value={f.headcountIn}
                onChange={set('headcountIn')}
              />
            </label>
          </div>
          <label className="block text-[13px]">
            Trang thiết bị bàn giao
            <textarea
              className="input mt-1"
              maxLength={500}
              value={f.equipmentNote}
              onChange={set('equipmentNote')}
            />
          </label>
          <label className="block text-[13px]">
            Sự việc trong ca (nếu có)
            <textarea
              className="input mt-1"
              maxLength={500}
              value={f.incidentNote}
              onChange={set('incidentNote')}
            />
          </label>
          <label className="block text-[13px]">
            Ghi chú khác
            <textarea className="input mt-1" maxLength={500} value={f.summary} onChange={set('summary')} />
          </label>
          <button className="btn btn-accent w-full !py-2.5" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Lưu biên bản'}
          </button>
        </form>
      ) : null}
      <StateNote loading={list.loading && !list.data} error={list.error} />
      <ul className="space-y-2">
        {(list.data?.items ?? []).map((h) => (
          <li key={h.id} className="glass space-y-1 p-3 text-[13px]">
            <div className="flex items-center gap-2">
              <b>{siteName(h.siteId, h.siteName)}</b>
              <span className="ml-auto">
                <Pill cls={HANDOVER_STATUS[h.status][1]}>{HANDOVER_STATUS[h.status][0]}</Pill>
              </span>
            </div>
            <div className="text-muted">
              {h.workDate.split('-').reverse().join('/')} · {shiftName(h.fromShiftTemplateId)} →{' '}
              {shiftName(h.toShiftTemplateId)} · quân số {h.headcountOut} → {h.headcountIn}
            </div>
            {h.equipmentNote ? <div>Thiết bị: {h.equipmentNote}</div> : null}
            {h.incidentNote ? <div className="text-red-700">Sự việc: {h.incidentNote}</div> : null}
            {h.status === 'draft' && h.createdBy !== me.user.id ? (
              <button className="btn btn-accent !py-1" onClick={() => void confirm(h.id)}>
                Xác nhận đã nhận ca
              </button>
            ) : null}
          </li>
        ))}
        {list.data && list.data.items.length === 0 ? (
          <li className="text-[13px] text-muted">Chưa có biên bản bàn giao nào.</li>
        ) : null}
      </ul>
    </div>
  );
}
