'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { sendJson, useApi } from '../../lib/use-api';
import { Field, FormActions, FormError, Modal } from '../form';
import { Select } from '../select';

export const CONTRACT_TYPE = {
  probation: 'Thử việc',
  fixed_term: 'Có thời hạn',
  indefinite: 'Không thời hạn',
  seasonal: 'Thời vụ',
} as const;
export const CONTRACT_STATUS = {
  active: 'Đang hiệu lực',
  expired: 'Đã hết hạn',
  terminated: 'Đã chấm dứt',
} as const;
export const END_REASON = {
  resigned: 'Tự xin nghỉ',
  abandoned: 'Nghỉ ngang',
  terminated: 'Bị chấm dứt',
  contract_end: 'Hết hợp đồng',
} as const;
type ContractType = keyof typeof CONTRACT_TYPE;
const todayVN = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const fmt = (d: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '–');

type LaborContract = {
  id: string;
  contractNo: string;
  type: ContractType;
  startDate: string;
  endDate: string | null;
  salaryNote: string | null;
  status: keyof typeof CONTRACT_STATUS;
};

/** Hợp đồng lao động của một nhân viên (khác hợp đồng dịch vụ với khách). */
export function LaborContractsDialog({
  employeeId,
  name,
  canWrite,
  onClose,
}: {
  employeeId: string;
  name: string;
  canWrite: boolean;
  onClose: () => void;
}) {
  const list = useApi<LaborContract[] | { items: LaborContract[] }>(
    `/api/employees/${employeeId}/labor-contracts`,
  );
  const items = Array.isArray(list.data) ? list.data : (list.data?.items ?? []);
  const [f, setF] = useState({
    contractNo: '',
    type: 'fixed_term' as ContractType,
    startDate: todayVN(),
    endDate: '',
    salaryNote: '',
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  async function add(e: FormEvent) {
    e.preventDefault();
    if (f.type !== 'indefinite' && !f.endDate) return setErr('Hợp đồng có thời hạn cần ngày kết thúc.');
    setBusy(true);
    const error = await sendJson('POST', `/api/employees/${employeeId}/labor-contracts`, {
      contractNo: f.contractNo.trim(),
      type: f.type,
      startDate: f.startDate,
      endDate: f.type === 'indefinite' ? undefined : f.endDate,
      salaryNote: f.salaryNote.trim() || undefined,
    });
    setBusy(false);
    if (error) return setErr(error);
    setErr('');
    setF({ ...f, contractNo: '', endDate: '', salaryNote: '' });
    list.reload();
  }
  async function setStatus(id: string, status: 'terminated') {
    const error = await sendJson('PATCH', `/api/labor-contracts/${id}`, { status });
    if (error) setErr(error);
    list.reload();
  }

  return (
    <Modal title={`Hợp đồng lao động: ${name}`} onClose={onClose} wide>
      <div className="space-y-4">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1">Số HĐ</th>
              <th>Loại</th>
              <th>Từ</th>
              <th>Đến</th>
              <th>Trạng thái</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id} className="border-t border-[var(--c-split)]">
                <td className="py-1.5 font-semibold">{c.contractNo}</td>
                <td>{CONTRACT_TYPE[c.type]}</td>
                <td>{fmt(c.startDate)}</td>
                <td>{c.type === 'indefinite' ? 'Không thời hạn' : fmt(c.endDate)}</td>
                <td>{CONTRACT_STATUS[c.status]}</td>
                <td className="text-right">
                  {canWrite && c.status === 'active' ? (
                    <button className="btn !px-2 !py-1" onClick={() => void setStatus(c.id, 'terminated')}>
                      Chấm dứt
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
            {list.data && items.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-3 text-center text-muted">
                  Chưa có hợp đồng lao động.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
        {canWrite ? (
          <form onSubmit={add} className="grid gap-3 sm:grid-cols-2">
            <Field label="Số hợp đồng">
              <input
                className="input"
                required
                maxLength={64}
                value={f.contractNo}
                onChange={set('contractNo')}
              />
            </Field>
            <Field label="Loại hợp đồng">
              <Select className="input" value={f.type} onChange={set('type')}>
                {Object.entries(CONTRACT_TYPE).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Ngày bắt đầu">
              <input type="date" className="input" required value={f.startDate} onChange={set('startDate')} />
            </Field>
            {f.type !== 'indefinite' ? (
              <Field label="Ngày kết thúc">
                <input type="date" className="input" value={f.endDate} onChange={set('endDate')} />
              </Field>
            ) : null}
            <Field label="Ghi chú lương, phụ cấp" full>
              <input className="input" maxLength={255} value={f.salaryNote} onChange={set('salaryNote')} />
            </Field>
            <div className="sm:col-span-2">
              <FormError text={err} />
              <FormActions busy={busy} onCancel={onClose} submit="Thêm hợp đồng" />
            </div>
          </form>
        ) : (
          <FormError text={err} />
        )}
      </div>
    </Modal>
  );
}

/** Cho nhân viên nghỉ việc: đóng kỳ làm việc, khóa tài khoản, thu hồi thẻ QR, hủy ca tương lai. */
export function TerminateDialog({
  employeeId,
  name,
  onClose,
  onSaved,
}: {
  employeeId: string;
  name: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState({
    endDate: todayVN(),
    endReason: 'resigned' as keyof typeof END_REASON,
    note: '',
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const error = await sendJson('POST', `/api/employees/${employeeId}/terminate`, {
      endDate: f.endDate,
      endReason: f.endReason,
      note: f.note.trim() || undefined,
    });
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }
  return (
    <Modal title={`Cho nghỉ việc: ${name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Ngày nghỉ">
          <input
            type="date"
            className="input"
            required
            value={f.endDate}
            onChange={(e) => setF({ ...f, endDate: e.target.value })}
          />
        </Field>
        <Field label="Lý do">
          <Select
            className="input"
            value={f.endReason}
            onChange={(e) => setF({ ...f, endReason: e.target.value as keyof typeof END_REASON })}
          >
            {Object.entries(END_REASON).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Ghi chú">
          <input
            className="input"
            maxLength={255}
            value={f.note}
            onChange={(e) => setF({ ...f, note: e.target.value })}
          />
        </Field>
        <p className="text-[12px] text-muted">
          Thao tác này kết thúc biên chế và hợp đồng đang hiệu lực, hủy ca chưa chấm sau ngày nghỉ, khóa tài
          khoản và thu hồi thẻ QR.
        </p>
        <FormError text={err} />
        <FormActions busy={busy} onCancel={onClose} submit="Xác nhận nghỉ việc" />
      </form>
    </Modal>
  );
}

type Physical = {
  heightCm: number | null;
  weightKg: number | null;
  healthCheckedAt: string | null;
  healthNote: string | null;
};

/** Tiêu chuẩn thể chất: chiều cao, cân nặng, khám sức khỏe. Ghi chú sức khỏe cần quyền dữ liệu nhạy cảm. */
export function PhysicalDialog({
  employeeId,
  name,
  canSensitive,
  onClose,
  onSaved,
}: {
  employeeId: string;
  name: string;
  canSensitive: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const cur = useApi<Physical>(`/api/employees/${employeeId}`);
  const [f, setF] = useState({ heightCm: '', weightKg: '', healthCheckedAt: '', healthNote: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!cur.data) return;
    setF({
      heightCm: cur.data.heightCm?.toString() ?? '',
      weightKg: cur.data.weightKg?.toString() ?? '',
      healthCheckedAt: cur.data.healthCheckedAt?.slice(0, 10) ?? '',
      healthNote: cur.data.healthNote ?? '',
    });
  }, [cur.data]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body: Record<string, unknown> = {};
    if (f.heightCm) body.heightCm = Number(f.heightCm);
    if (f.weightKg) body.weightKg = Number(f.weightKg);
    if (f.healthCheckedAt) body.healthCheckedAt = f.healthCheckedAt;
    if (canSensitive) body.healthNote = f.healthNote.trim() || null;
    const error = await sendJson('PATCH', `/api/employees/${employeeId}`, body);
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <Modal title={`Thể chất và sức khỏe: ${name}`} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Chiều cao (cm)">
          <input
            type="number"
            min={100}
            max={250}
            className="input"
            value={f.heightCm}
            onChange={set('heightCm')}
          />
        </Field>
        <Field label="Cân nặng (kg)">
          <input
            type="number"
            min={20}
            max={250}
            step="0.1"
            className="input"
            value={f.weightKg}
            onChange={set('weightKg')}
          />
        </Field>
        <Field label="Ngày khám sức khỏe gần nhất" full>
          <input type="date" className="input" value={f.healthCheckedAt} onChange={set('healthCheckedAt')} />
        </Field>
        {canSensitive ? (
          <Field label="Ghi chú sức khỏe" full>
            <input className="input" maxLength={255} value={f.healthNote} onChange={set('healthNote')} />
          </Field>
        ) : null}
        <div className="sm:col-span-2">
          <FormError text={err} />
          <FormActions busy={busy} onCancel={onClose} />
        </div>
      </form>
    </Modal>
  );
}
