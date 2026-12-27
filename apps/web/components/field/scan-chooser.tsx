'use client';

import { ScanFace, Users } from 'lucide-react';
import type { SelfInfo } from './my-attendance';

/** Bảng chọn khi bấm nút tròn giữa: chấm cho mình hay cho người khác. */
export function ScanChooser({
  self,
  others,
  onSelf,
  onOthers,
  onClose,
}: {
  self: SelfInfo;
  others: boolean;
  onSelf: () => void;
  onOthers: () => void;
  onClose: () => void;
}) {
  const pick = (go: () => void) => () => {
    onClose();
    go();
  };
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chấm công"
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[640px] space-y-2.5 rounded-t-3xl bg-[var(--fx-bg)] p-4 pb-8"
        onClick={(e) => e.stopPropagation()}
      >
        {self.linked ? (
          <button
            type="button"
            className="fx-gold-btn flex w-full items-center justify-center gap-2 !min-h-[56px] !rounded-2xl !text-[17px]"
            onClick={pick(onSelf)}
          >
            {self.method === 'face' ? <ScanFace size={24} /> : null}
            {self.verb} cho tôi
          </button>
        ) : (
          <p className="note-warn px-3 py-2 text-[13px]">
            Tài khoản chưa gắn với hồ sơ nhân viên nên chưa tự chấm công được.
          </p>
        )}
        {others ? (
          <button type="button" className="btn w-full !min-h-[52px]" onClick={pick(onOthers)}>
            <Users size={20} /> Chấm cho người khác
          </button>
        ) : null}
        <button type="button" className="btn w-full" onClick={onClose}>
          Đóng
        </button>
      </div>
    </div>
  );
}
