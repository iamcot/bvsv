'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../../lib/auth';
import { sendJson } from '../../lib/use-api';
import { Field, FormActions, FormError, Modal } from '../form';
import { moveBody, ParentSelect } from './parent-select';

type Contact = { name?: string; phone?: string; email?: string };
type Row = { id: string; code: string; taxCode: string | null; name: string; contact: Contact | null };

/** Tạo hoặc sửa khách hàng. `customer` có giá trị = sửa (đổi được cả mã). */
export function CustomerForm({
  customer,
  groupId,
  onClose,
  onSaved,
}: {
  /** Nhóm hiện tại của khách (sửa): đổi được nhóm ngay trong form. */
  groupId?: string | null;
  customer?: { id: string; code: string; name: string; shortName?: string | null; taxCode?: string | null };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [code, setCode] = useState(customer?.code ?? '');
  const [taxCode, setTaxCode] = useState(customer?.taxCode ?? '');
  const [name, setName] = useState(customer?.name ?? '');
  const [shortName, setShortName] = useState(customer?.shortName ?? '');
  // Form mở từ nơi chưa có MST trong dữ liệu: chờ tải xong mới gửi MST để không xóa nhầm.
  const [taxLoaded, setTaxLoaded] = useState(!customer || customer.taxCode !== undefined);
  const [looking, setLooking] = useState(false);
  const [hint, setHint] = useState('');
  const [contact, setContact] = useState<Contact>({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [group, setGroup] = useState(groupId ?? '');

  useEffect(() => {
    if (!customer) return;
    void (async () => {
      try {
        const res = await apiFetch(`/api/customers/list?pageSize=50&q=${encodeURIComponent(customer.code)}`);
        if (!res.ok) return;
        const row = ((await res.json()) as { items: Row[] }).items.find((r) => r.id === customer.id);
        if (row?.contact) setContact(row.contact);
        if (row) {
          setTaxCode((t) => t || (row.taxCode ?? ''));
          setTaxLoaded(true);
        }
      } catch {
        /* liên hệ không bắt buộc */
      }
    })();
  }, [customer]);

  const tax = taxCode.trim();
  const taxOk = /^\d{10}(-\d{3})?$/.test(tax);

  /** Điền tên doanh nghiệp từ MST (API công khai, tên đã đổi sang Capital Case). */
  async function lookup() {
    setLooking(true);
    setErr('');
    setHint('');
    try {
      const res = await apiFetch(`/api/customers/tax-lookup?taxCode=${encodeURIComponent(tax)}`);
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { message?: string } | null;
        setErr(j?.message ?? 'Không tra được MST');
      } else {
        const j = (await res.json()) as { name: string; address: string | null };
        setName(j.name);
        setHint(j.address ? `Địa chỉ đăng ký: ${j.address}` : '');
      }
    } catch {
      setErr('Không kết nối được máy chủ');
    }
    setLooking(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const clean = Object.fromEntries(Object.entries(contact).filter(([, v]) => v && v.trim()));
    const error = customer
      ? await sendJson('PATCH', `/api/customers/${customer.id}`, {
          ...(tax ? {} : { code: code.trim() }),
          ...(taxLoaded ? { taxCode: tax || null } : {}),
          name: name.trim(),
          shortName: shortName.trim() || null,
          contact: clean,
        })
      : await sendJson('POST', '/api/customers', {
          ...(tax ? {} : { code: code.trim() }),
          taxCode: tax || null,
          name: name.trim(),
          shortName: shortName.trim() || null,
          contact: clean,
        });
    if (!error && customer && group !== (groupId ?? '')) {
      const moveErr = await sendJson(
        'POST',
        '/api/customer-tree/move',
        moveBody('customer', [customer.id], group),
      );
      if (moveErr) {
        setBusy(false);
        return setErr(`Đã lưu thông tin nhưng chưa đổi nhóm: ${moveErr}`);
      }
    }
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
        <Field label="Mã số thuế (MST)" hint="Có MST thì dùng MST làm mã khách hàng.">
          <div className="flex gap-2">
            <input
              className="input"
              value={taxCode}
              onChange={(e) => setTaxCode(e.target.value)}
              maxLength={14}
              inputMode="numeric"
              placeholder="10 số hoặc 10 số-3 số"
              pattern="\d{10}(-\d{3})?"
              title="MST gồm 10 số (đơn vị phụ thuộc: 10 số-3 số)"
            />
            <button type="button" className="btn" disabled={!taxOk || looking} onClick={() => void lookup()}>
              {looking ? 'Đang tra…' : 'Tra MST'}
            </button>
          </div>
        </Field>
        <Field
          label="Mã khách hàng"
          hint={tax ? 'Tự lấy theo MST.' : 'Chưa có MST: nhập mã tạm (chữ không dấu, số, - _ .).'}
        >
          <input
            className="input"
            value={tax || code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={32}
            pattern="[A-Za-z0-9._\-]+"
            title="Chữ không dấu, số và dấu - _ ."
            disabled={Boolean(tax)}
            required
          />
        </Field>
        <Field label="Tên khách hàng" full hint={hint}>
          <div className="flex gap-2">
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={191}
              required
            />
            <a
              className="btn whitespace-nowrap"
              target="_blank"
              rel="noopener noreferrer"
              href={`https://masothue.com/Search/?q=${encodeURIComponent(name.trim())}&type=auto`}
              aria-disabled={!name.trim()}
              title="Chưa có API công khai miễn phí tra MST theo tên: mở trang tra cứu masothue.com, copy MST về đây"
            >
              Tìm MST theo tên ↗
            </a>
          </div>
        </Field>
        <Field
          label="Tên ngắn"
          full
          hint="Hiện gọn trong cây khách hàng, vd. “CN Thủ Đức”. Để trống thì dùng tên đầy đủ."
        >
          <input
            className="input"
            maxLength={100}
            value={shortName}
            onChange={(e) => setShortName(e.target.value)}
            placeholder="Tên gọi ngắn dễ phân biệt"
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
        {customer ? (
          <ParentSelect kind="customer" label="Nhóm khách hàng" value={group} onChange={setGroup} />
        ) : null}
        <FormError text={err} />
        <FormActions busy={busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}
