'use client';

import { Printer, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/auth';
import { readError, sendJson } from '../../lib/use-api';
import { QrImage } from '../qr-image';

type Card = { id: string; code: string; fullName: string; unit: string; status: string; qrToken: string };

/** Xem, in (thẻ 86×54 mm) và đổi mã QR chấm công của một nhân sự. Mỗi lần xem mã đều ghi nhật ký ở API. */
export function QrCardDialog({
  employeeId,
  name,
  onClose,
}: {
  employeeId: string;
  name: string;
  onClose: () => void;
}) {
  const [card, setCard] = useState<Card | null>(null);
  const [msg, setMsg] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let off = false;
    void (async () => {
      const res = await apiFetch(`/api/employees/qr-cards?ids=${employeeId}`);
      if (off) return;
      if (!res.ok) return setMsg(await readError(res));
      const rows = (await res.json()) as Card[];
      setCard(rows[0] ?? null);
    })();
    return () => {
      off = true;
    };
  }, [employeeId, tick]);

  async function rotate() {
    if (!window.confirm(`Đổi mã QR của ${name}? Thẻ cũ sẽ không dùng được nữa.`)) return;
    const err = await sendJson('POST', `/api/employees/${employeeId}/qr/rotate`);
    if (err) return setMsg(err);
    setMsg(`Đã đổi mã QR của ${name}. Hãy in thẻ mới.`);
    setTick((t) => t + 1);
  }

  return (
    <div className="fixed inset-0 z-50 overflow-auto bg-white p-4 text-black">
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <button className="btn btn-accent" disabled={!card} onClick={() => window.print()}>
          <Printer size={15} /> In thẻ
        </button>
        <button className="btn" onClick={() => void rotate()}>
          <RefreshCw size={15} /> Đổi mã
        </button>
        <button className="btn" onClick={onClose}>
          Đóng
        </button>
        <span className="text-[14px]">Mã QR của {name} (khổ thẻ 86×54 mm)</span>
      </div>
      {msg ? (
        <p role="status" className="mb-3 text-[14px] print:hidden">
          {msg}
        </p>
      ) : null}
      {card ? (
        <div id="qr-print" className="flex flex-wrap gap-[4mm]">
          <div
            style={{ width: '86mm', height: '54mm', breakInside: 'avoid' }}
            className="flex items-center gap-3 rounded-md border border-black p-3"
          >
            <QrImage value={card.qrToken} size={140} />
            <div className="min-w-0 text-[14px] leading-snug">
              <div className="text-xs font-bold">BẢO VỆ SAO VÀNG</div>
              <div className="mt-1 text-[15px] font-extrabold">{card.fullName}</div>
              <div className="text-xs">{card.code}</div>
              <div className="text-xs">{card.unit}</div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
