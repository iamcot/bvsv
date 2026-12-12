'use client';

import QRCode from 'qrcode';
import { useState } from 'react';
import { sendJson, useApi } from '../../lib/use-api';
import { useAuth } from '../auth-provider';
import { FormError, Modal } from '../form';
import { QrImage } from '../qr-image';

type SiteQr = { token: string; siteCode: string; siteName: string };

/** Mã QR dán tại mục tiêu (xác nhận người chấm đang đứng đúng mục tiêu). In ra giấy khổ A5. */
export function SiteQrDialog({
  siteId,
  siteName,
  onClose,
}: {
  siteId: string;
  siteName: string;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const qr = useApi<SiteQr>(`/api/sites/${siteId}/qr`);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const value = qr.data ? `BVSV-SITE:${qr.data.token}` : '';

  async function rotate() {
    setBusy(true);
    const e = await sendJson('POST', `/api/sites/${siteId}/qr/rotate`);
    setBusy(false);
    if (e) return setErr(e);
    setErr('');
    qr.reload();
  }

  async function print() {
    if (!qr.data) return;
    const img = await QRCode.toDataURL(value, { margin: 2, width: 700, errorCorrectionLevel: 'H' });
    const w = window.open('', '_blank', 'width=700,height=900');
    if (!w) return setErr('Trình duyệt chặn cửa sổ in. Cho phép cửa sổ bật lên rồi thử lại.');
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    w.document.write(
      `<html><head><title>QR ${esc(qr.data.siteCode)}</title><style>body{font-family:sans-serif;text-align:center;padding:40px}img{width:420px;height:420px}h1{font-size:26px;margin:8px 0}p{font-size:16px;color:#444}</style></head><body><h1>${esc(qr.data.siteName)}</h1><p>Mã mục tiêu: ${esc(qr.data.siteCode)}</p><img src="${img}" alt="QR"/><p>Quét mã này khi chấm công vào/ra ca tại mục tiêu.</p></body></html>`,
    );
    w.document.close();
    w.focus();
    w.print();
  }

  return (
    <Modal title={`Mã QR mục tiêu: ${siteName}`} onClose={onClose}>
      {qr.error ? <FormError text={qr.error} /> : null}
      {qr.data ? (
        <div className="grid justify-items-center gap-3 text-center">
          <QrImage value={value} size={220} />
          <div className="text-[13px] text-muted">
            Mã mục tiêu <b className="font-mono">{qr.data.siteCode}</b>. Đổi mã khi bị lộ hoặc mất, mã cũ sẽ
            hết hiệu lực.
          </div>
          <FormError text={err} />
          <div className="flex gap-2">
            <button className="btn btn-accent" onClick={() => void print()}>
              In mã
            </button>
            {can('sites.write') ? (
              <button className="btn" disabled={busy} onClick={() => void rotate()}>
                {busy ? 'Đang đổi…' : 'Đổi mã QR'}
              </button>
            ) : null}
          </div>
        </div>
      ) : qr.loading ? (
        <p className="text-[13px] text-muted">Đang tải…</p>
      ) : null}
    </Modal>
  );
}
