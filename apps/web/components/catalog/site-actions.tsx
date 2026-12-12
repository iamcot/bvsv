'use client';

import { Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../../lib/auth';
import { sendJson } from '../../lib/use-api';
import { Field, FormActions, FormError, Modal } from '../form';

/** Chuyển mục tiêu sang khách hàng khác (chỉ admin): dùng khi import hoặc tạo nhầm khách hàng. */
export function MoveSiteDialog({
  siteId,
  siteName,
  currentCustomerId,
  onClose,
  onSaved,
}: {
  siteId: string;
  siteName: string;
  currentCustomerId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [customers, setCustomers] = useState<{ id: string; code: string; name: string }[]>([]);
  const [to, setTo] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await apiFetch('/api/customers/list?pageSize=200');
      if (res.ok) setCustomers(((await res.json()) as { items: typeof customers }).items);
    })();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const error = await sendJson('PATCH', `/api/sites/${siteId}`, { customerId: to });
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }

  return (
    <Modal title={`Chuyển mục tiêu: ${siteName}`} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3">
        <Field
          label="Chuyển sang khách hàng"
          hint="Nhóm (tên chi nhánh của khách) của mục tiêu sẽ bị xóa vì thuộc khách cũ; có thể đặt lại khi sửa mục tiêu. Lịch ca, lượt chấm và định biên giữ nguyên."
        >
          <select className="input mt-1" required value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Chọn khách hàng…</option>
            {customers
              .filter((c) => c.id !== currentCustomerId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
          </select>
        </Field>
        <FormError text={err} />
        <FormActions busy={busy} onCancel={onClose} submit="Chuyển" />
      </form>
    </Modal>
  );
}

/** Nút xóa hai bước (bấm → xác nhận). API từ chối kèm lý do nếu còn dữ liệu liên kết. */
export function DeleteButton({
  path,
  label,
  onDeleted,
  onError,
}: {
  path: string;
  label: string;
  onDeleted: () => void;
  onError: (message: string) => void;
}) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    const error = await sendJson('DELETE', path);
    setBusy(false);
    setAsk(false);
    if (error) onError(error);
    else onDeleted();
  }

  return ask ? (
    <span className="inline-flex items-center gap-1">
      <button
        className="btn !border-red-600 !bg-red-600 !px-2 !py-1 text-white"
        disabled={busy}
        onClick={() => void run()}
      >
        {busy ? 'Đang xóa…' : 'Xác nhận xóa'}
      </button>
      <button className="btn !px-2 !py-1" onClick={() => setAsk(false)}>
        Hủy
      </button>
    </span>
  ) : (
    <button className="btn !px-2 !py-1" onClick={() => setAsk(true)} aria-label={label} title={label}>
      <Trash2 size={13} />
    </button>
  );
}
