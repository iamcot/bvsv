'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { sendJson, useApi } from '../../lib/use-api';
import { Field, FormActions, FormError, Modal } from '../form';
import { Select } from '../select';

type Standards = {
  configured?: boolean;
  minAge: number | null;
  maxAge: number | null;
  minHeightCm: number | null;
  minExperienceMonths: number | null;
  requiredCertTypeIds: string[] | null;
  note: string | null;
  enforcement: 'block' | 'warn';
};
type CertType = { id: string; name: string };

/** Tiêu chuẩn nhân sự mà khách hàng yêu cầu tại mục tiêu; kiểm tra khi điều động. */
export function SiteStandardsDialog({
  siteId,
  siteName,
  canWrite,
  onClose,
}: {
  siteId: string;
  siteName: string;
  canWrite: boolean;
  onClose: () => void;
}) {
  const cur = useApi<Standards>(`/api/sites/${siteId}/standards`);
  const def = useApi<Standards>('/api/sites/standards/default');
  const types = useApi<CertType[] | { items: CertType[] }>('/api/certificate-types');
  const typeList = Array.isArray(types.data) ? types.data : (types.data?.items ?? []);
  const [f, setF] = useState({
    minAge: '',
    maxAge: '',
    minHeightCm: '',
    minExperienceMonths: '',
    note: '',
    enforcement: 'warn' as 'block' | 'warn',
  });
  const [certs, setCerts] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // Mục tiêu chưa có tiêu chuẩn thì gợi ý theo tiêu chuẩn mặc định toàn công ty (Q22), chưa lưu cho đến khi bấm Lưu.
  const suggested = Boolean(cur.data && !cur.data.configured && def.data?.configured);
  useEffect(() => {
    const d = cur.data && !cur.data.configured && def.data?.configured ? def.data : cur.data;
    if (!d) return;
    setF({
      minAge: d.minAge?.toString() ?? '',
      maxAge: d.maxAge?.toString() ?? '',
      minHeightCm: d.minHeightCm?.toString() ?? '',
      minExperienceMonths: d.minExperienceMonths?.toString() ?? '',
      note: d.note ?? '',
      enforcement: d.enforcement ?? 'warn',
    });
    setCerts(d.requiredCertTypeIds ?? []);
  }, [cur.data, def.data]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  const num = (v: string) => (v.trim() ? Number(v) : undefined);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const error = await sendJson('PUT', `/api/sites/${siteId}/standards`, {
      minAge: num(f.minAge),
      maxAge: num(f.maxAge),
      minHeightCm: num(f.minHeightCm),
      minExperienceMonths: num(f.minExperienceMonths),
      requiredCertTypeIds: certs,
      note: f.note.trim() || undefined,
      enforcement: f.enforcement,
    });
    setBusy(false);
    if (error) return setErr(error);
    onClose();
  }

  return (
    <Modal title={`Tiêu chuẩn nhân sự: ${siteName}`} onClose={onClose} wide>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        {suggested ? (
          <p className="text-[13px] text-muted sm:col-span-2">
            Mục tiêu chưa có tiêu chuẩn riêng: các ô đang điền sẵn theo tiêu chuẩn mặc định toàn công ty. Bấm
            Lưu để áp dụng cho mục tiêu này.
          </p>
        ) : null}
        <Field label="Tuổi tối thiểu">
          <input
            type="number"
            min={16}
            max={80}
            className="input"
            disabled={!canWrite}
            value={f.minAge}
            onChange={set('minAge')}
          />
        </Field>
        <Field label="Tuổi tối đa">
          <input
            type="number"
            min={16}
            max={80}
            className="input"
            disabled={!canWrite}
            value={f.maxAge}
            onChange={set('maxAge')}
          />
        </Field>
        <Field label="Chiều cao tối thiểu (cm)">
          <input
            type="number"
            min={100}
            max={250}
            className="input"
            disabled={!canWrite}
            value={f.minHeightCm}
            onChange={set('minHeightCm')}
          />
        </Field>
        <Field label="Kinh nghiệm tối thiểu (tháng)">
          <input
            type="number"
            min={0}
            className="input"
            disabled={!canWrite}
            value={f.minExperienceMonths}
            onChange={set('minExperienceMonths')}
          />
        </Field>
        <Field label="Chứng chỉ bắt buộc (còn hạn)" full>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {typeList.map((t) => (
              <label key={t.id} className="flex items-center gap-1.5 text-[13px]">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={certs.includes(t.id)}
                  onChange={(e) =>
                    setCerts((c) => (e.target.checked ? [...c, t.id] : c.filter((x) => x !== t.id)))
                  }
                />
                {t.name}
              </label>
            ))}
            {types.data && typeList.length === 0 ? (
              <span className="text-[13px] text-muted">Chưa có loại chứng chỉ nào.</span>
            ) : null}
          </div>
        </Field>
        <Field
          label="Khi không đạt"
          full
          hint="Cảnh báo: vẫn điều được, ghi nhận vào lệnh. Chặn: chỉ điều được khi có người có quyền duyệt ngoại lệ."
        >
          <Select className="input" disabled={!canWrite} value={f.enforcement} onChange={set('enforcement')}>
            <option value="warn">Cảnh báo</option>
            <option value="block">Chặn, cần duyệt ngoại lệ</option>
          </Select>
        </Field>
        <Field label="Ghi chú" full>
          <input
            className="input"
            maxLength={255}
            disabled={!canWrite}
            value={f.note}
            onChange={set('note')}
          />
        </Field>
        <div className="sm:col-span-2">
          <FormError text={err || cur.error} />
          {canWrite ? <FormActions busy={busy} onCancel={onClose} /> : null}
        </div>
      </form>
    </Modal>
  );
}
