'use client';

import { useState, type FormEvent } from 'react';
import { sendJson } from '../../lib/use-api';
import { EmployeePicker, type EmployeeOption } from '../employee-picker';
import { BranchSelect, Field, FormActions, FormError, Modal } from '../form';

/** Chuyển đơn vị quản lý và/hoặc cán bộ phụ trách cho những người đã chọn. */
export function TransferDialog({
  ids,
  onClose,
  onSaved,
}: {
  ids: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [orgUnitId, setOrgUnitId] = useState('');
  const [officer, setOfficer] = useState<EmployeeOption | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!orgUnitId && !officer) return setErr('Chọn đơn vị mới hoặc cán bộ phụ trách mới.');
    setBusy(true);
    const error = await sendJson('POST', '/api/employees/transfer', {
      ids,
      ...(orgUnitId ? { orgUnitId } : {}),
      ...(officer ? { officerId: officer.id } : {}),
    });
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }

  return (
    <Modal title={`Chuyển đơn vị quản lý · ${ids.length} người`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Đơn vị (chi nhánh) mới" hint="Để trống = giữ nguyên">
          <BranchSelect value={orgUnitId} onChange={setOrgUnitId} />
        </Field>
        <EmployeePicker
          label="Cán bộ phụ trách mới (để trống = giữ nguyên)"
          value={officer}
          onChange={setOfficer}
        />
        <p className="text-[13px] text-muted">
          Mục tiêu đang gán không đổi. Muốn đổi mục tiêu, mở từng hồ sơ.
        </p>
        <FormError text={err} />
        <FormActions busy={busy} onCancel={onClose} submit="Chuyển" />
      </form>
    </Modal>
  );
}
