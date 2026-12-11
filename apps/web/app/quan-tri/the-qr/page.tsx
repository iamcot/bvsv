'use client';

import { useWorkUnit } from '../../../components/work-unit';
import { Printer, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { DataTable } from '../../../components/data-table';
import { QrImage } from '../../../components/qr-image';
import { PageHeader, Pill, StateNote } from '../../../components/ui';
import { apiFetch } from '../../../lib/auth';
import { readError, sendJson, useApi } from '../../../lib/use-api';

type Person = {
  id: string;
  code: string;
  name: string;
  status: 'active' | 'suspended' | 'resigned' | 'abandoned';
  unit: { name: string };
};
type Card = { id: string; code: string; fullName: string; unit: string; status: string; qrToken: string };

export default function QrCardsPage() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const qs = new URLSearchParams({ pageSize: '200', status: 'active' });
  if (debounced) qs.set('q', debounced);
  const { scoped } = useWorkUnit();
  const list = useApi<{ total: number; items: Person[] }>(
    can('people.write') ? scoped(`/api/people?${qs}`) : null,
  );
  const [picked, setPicked] = useState<string[]>([]);
  const [cards, setCards] = useState<Card[] | null>(null);
  const [msg, setMsg] = useState('');

  async function load(ids: string[]) {
    if (!ids.length) return;
    setMsg('');
    const res = await apiFetch(`/api/employees/qr-cards?ids=${ids.slice(0, 100).join(',')}`);
    if (!res.ok) return setMsg(await readError(res));
    setCards((await res.json()) as Card[]);
  }

  async function rotate(p: Person) {
    if (!window.confirm(`Đổi mã QR của ${p.name}? Thẻ cũ sẽ không dùng được nữa.`)) return;
    const err = await sendJson('POST', `/api/employees/${p.id}/qr/rotate`);
    setMsg(err ?? `Đã đổi mã QR của ${p.name}. Hãy in thẻ mới.`);
  }

  if (!can('people.write')) return <p className="text-[13px]">Bạn không có quyền quản lý thẻ QR.</p>;

  return (
    <>
      <PageHeader
        scoped
        title="Thẻ QR nhân viên"
        sub="In thẻ QR để chấm công. Mất hoặc lộ thẻ thì đổi mã: thẻ cũ vô hiệu ngay. Mỗi lần xem mã đều được ghi nhật ký."
        actions={
          <button className="btn btn-accent" disabled={!picked.length} onClick={() => void load(picked)}>
            <Printer size={15} /> In thẻ đã chọn{picked.length ? ` (${Math.min(picked.length, 100)})` : ''}
          </button>
        }
      />
      <div className="glass mb-3 p-3">
        <input
          className="input"
          placeholder="Tìm tên, SĐT, 4 số CCCD…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {msg ? (
        <p role="status" className="mb-3 text-[13px]">
          {msg}
        </p>
      ) : null}
      <StateNote loading={list.loading} error={list.error}>
        <DataTable
          rows={list.data?.items ?? []}
          rowKey={(p) => p.id}
          selectable
          onSelectionChange={setPicked}
          columns={[
            {
              key: 'name',
              header: 'Họ tên',
              cell: (p) => p.name,
              sort: (p) => p.name,
              className: 'font-semibold',
            },
            { key: 'code', header: 'Mã', cell: (p) => p.code, className: 'font-mono text-xs' },
            { key: 'unit', header: 'Chi nhánh', cell: (p) => p.unit.name, sort: (p) => p.unit.name },
            {
              key: 'st',
              header: 'Trạng thái',
              cell: (p) => <Pill cls="p-ok">{p.status === 'active' ? 'Đang làm' : p.status}</Pill>,
            },
            {
              key: 'act',
              header: '',
              cell: (p) => (
                <span className="flex gap-1.5 whitespace-nowrap">
                  <button className="btn !px-2.5 !py-1" onClick={() => void load([p.id])}>
                    <Printer size={13} /> In
                  </button>
                  <button className="btn !px-2.5 !py-1" onClick={() => void rotate(p)}>
                    <RefreshCw size={13} /> Đổi mã
                  </button>
                </span>
              ),
            },
          ]}
          empty="Không có nhân viên nào."
        />
      </StateNote>
      {list.data && list.data.total > list.data.items.length ? (
        <p className="mt-2 text-xs text-muted">
          Chỉ hiện {list.data.items.length}/{list.data.total} người đầu tiên, hãy dùng ô tìm để thu hẹp.
        </p>
      ) : null}

      {cards ? (
        <div className="fixed inset-0 z-50 overflow-auto bg-white p-4 text-black">
          <div className="mb-3 flex gap-2 print:hidden">
            <button className="btn btn-accent" onClick={() => window.print()}>
              <Printer size={15} /> In
            </button>
            <button className="btn" onClick={() => setCards(null)}>
              Đóng
            </button>
            <span className="self-center text-[13px]">{cards.length} thẻ (khổ thẻ 86×54 mm)</span>
          </div>
          <div id="qr-print" className="flex flex-wrap gap-[4mm]">
            {cards.map((c) => (
              <div
                key={c.id}
                style={{ width: '86mm', height: '54mm', breakInside: 'avoid' }}
                className="flex items-center gap-3 rounded-md border border-black p-3"
              >
                <QrImage value={c.qrToken} size={140} />
                <div className="min-w-0 text-[13px] leading-snug">
                  <div className="text-[10px] font-bold tracking-widest">BẢO VỆ SAO VÀNG</div>
                  <div className="mt-1 text-[15px] font-extrabold">{c.fullName}</div>
                  <div className="font-mono text-xs">{c.code}</div>
                  <div className="text-xs">{c.unit}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}
