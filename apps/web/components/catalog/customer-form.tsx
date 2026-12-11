'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../../lib/auth';
import { sendJson } from '../../lib/use-api';
import { Field, FormActions, FormError, Modal } from '../form';

type Contact = { name?: string; phone?: string; email?: string };
type Row = { id: string; code: string; name: string; contact: Contact | null };

/** Tạo hoặc sửa khách hàng. `customer` có giá trị = sửa (đổi được cả mã). */
export function CustomerForm({
  customer,
  onClose,
  onSaved,
}: {
  customer?: { id: string; code: string; name: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [code, setCode] = useState(customer?.code ?? '');
  const [name, setName] = useState(customer?.name ?? '');
  const [contact, setContact] = useState<Contact>({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!customer) return;
    void (async () => {
      try {
        const res = await apiFetch(`/api/customers/list?pageSize=50&q=${encodeURIComponent(customer.code)}`);
        if (!res.ok) return;
        const row = ((await res.json()) as { items: Row[] }).items.find((r) => r.id === customer.id);
        if (row?.contact) setContact(row.contact);
      } catch {
        /* liên hệ không bắt buộc */
      }
    })();
  }, [customer]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const clean = Object.fromEntries(Object.entries(contact).filter(([, v]) => v && v.trim()));
    const error = customer
      ? await sendJson('PATCH', `/api/customers/${customer.id}`, {
          code: code.trim(),
          name: name.trim(),
          contact: clean,
        })
      : await sendJson('POST', '/api/customers', { code: code.trim(), name: name.trim(), contact: clean });
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }

  const c = (k: keyof Contact) => ({
    value: contact[k] ?? '',
    onChange: (e: { target: { value: string } }) => setContact((x) => ({ ...x, [k]: e.target.value })),
  });

  return (
    <Modal title={customer ? 'Sửa khách hàng' : 'Thêm khách hàng'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Mã khách hàng" hint="Chữ không dấu, số, - _ . Đổi mã không ảnh hưởng mục tiêu đã có.">
          <input
            className="input"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={32}
            pattern="[A-Za-z0-9._\-]+"
            title="Chữ không dấu, số và dấu - _ ."
            required
          />
        </Field>
        <Field label="Tên khách hàng">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={191}
            required
          />
        </Field>
        <Field label="Người liên hệ">
          <input className="input" maxLength={100} {...c('name')} />
        </Field>
        <Field label="Số điện thoại">
          <input className="input" maxLength={30} {...c('phone')} />
        </Field>
        <Field label="Email" full>
          <input className="input" type="email" maxLength={100} {...c('email')} />
        </Field>
        <FormError text={err} />
        <FormActions busy={busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}
