'use client';

import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/auth';
import { readError, useApi } from '../../lib/use-api';

type Face = {
  status: 'none' | 'enrolled' | 'disabled';
  samples: string[];
  pending: string[];
  rejected: boolean;
};

function Photo({ id }: { id: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true;
    let made = '';
    void apiFetch(`/api/staff-attendance/me/face/${id}/photo`).then(async (r) => {
      if (!r.ok || !alive) return;
      made = URL.createObjectURL(await r.blob());
      setUrl(made);
    });
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  return url ? (
    <img src={url} alt="Ảnh khuôn mặt" className="aspect-square w-full rounded-xl object-cover" />
  ) : (
    <div className="aspect-square w-full rounded-xl bg-black/10" />
  );
}

const Photos = ({ ids }: { ids: string[] }) => (
  <div className="grid grid-cols-3 gap-2">
    {ids.map((id) => (
      <Photo key={id} id={id} />
    ))}
  </div>
);

/** Ảnh khuôn mặt của người đăng nhập: xem, quét lại, hủy bộ đang chờ duyệt. */
export function MyFace({
  onScan,
  onClose,
  onChanged,
}: {
  onScan: () => void;
  onClose: () => void;
  onChanged: () => void;
}) {
  const res = useApi<Face>('/api/staff-attendance/me/face');
  const [err, setErr] = useState('');
  const face = res.data;

  async function cancel() {
    const r = await apiFetch('/api/staff-attendance/me/face/pending', { method: 'DELETE' });
    setErr(r.ok ? '' : await readError(r));
    res.reload();
    onChanged();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Khuôn mặt của tôi"
      className="fixed inset-0 z-50 overflow-y-auto bg-[var(--fx-bg)] p-4"
    >
      <div className="mx-auto max-w-[420px] space-y-3">
        <div className="flex items-center">
          <h2 className="flex-1 text-[17px] font-extrabold">Khuôn mặt của tôi</h2>
          <button type="button" className="btn !px-2" aria-label="Đóng" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {err || res.error ? (
          <p className="note-bad rounded-md px-3 py-2 text-[13px]">{err || res.error}</p>
        ) : null}
        {!face ? (
          <p className="text-[13px] text-muted">{res.error ? '' : 'Đang tải…'}</p>
        ) : face.status === 'disabled' ? (
          <p className="note-warn px-3 py-2 text-[13px]">
            Nhận diện khuôn mặt của bạn đang tắt. Liên hệ Hành chính.
          </p>
        ) : (
          <>
            {face.pending.length ? (
              <section className="glass space-y-2 p-3">
                <h3 className="text-[13px] font-bold">
                  Đang chờ Hành chính duyệt ({face.pending.length} ảnh)
                </h3>
                <Photos ids={face.pending} />
                <button type="button" className="btn w-full" onClick={() => void cancel()}>
                  Hủy ảnh đang chờ
                </button>
              </section>
            ) : face.rejected ? (
              <p className="note-warn px-3 py-2 text-[13px]">
                Lần gửi ảnh gần nhất bị từ chối. Hãy quét lại.
              </p>
            ) : null}
            {face.status === 'enrolled' ? (
              <section className="glass space-y-2 p-3">
                <h3 className="text-[13px] font-bold">Ảnh đang dùng để nhận diện</h3>
                <Photos ids={face.samples} />
              </section>
            ) : null}
            <button type="button" className="fx-gold-btn w-full !min-h-[52px] !rounded-2xl" onClick={onScan}>
              {face.status === 'enrolled' || face.pending.length
                ? 'Quét lại 5 góc'
                : 'Đăng ký khuôn mặt (quét 5 góc)'}
            </button>
            {face.status === 'enrolled' ? (
              <p className="text-center text-[12px] text-muted">
                Ảnh mới được dùng sau khi Hành chính duyệt. Trong lúc chờ vẫn chấm bằng ảnh cũ.
              </p>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
