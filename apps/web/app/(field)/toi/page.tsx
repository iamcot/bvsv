'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { PushToggle } from '../../../components/notification-bell';
import { ChangePasswordForm } from '../../../components/change-password-form';
import { discardQueued, flushQueue, loadQueue, type QueuedPunch } from '../../../lib/punch';

/** Tài khoản, hàng đợi chấm công chờ gửi (offline) và đổi mật khẩu. */
export default function Me() {
  const { me, logout } = useAuth();
  const [queue, setQueue] = useState<QueuedPunch[]>([]);
  const [msg, setMsg] = useState('');
  const [pw, setPw] = useState(false);
  useEffect(() => {
    const upd = () => setQueue(loadQueue());
    upd();
    window.addEventListener('bvsv-queue', upd);
    return () => window.removeEventListener('bvsv-queue', upd);
  }, []);

  async function retry() {
    const r = await flushQueue();
    setQueue(loadQueue());
    setMsg(
      r.rejected.length
        ? `Bị từ chối: ${r.rejected[0]!.message}`
        : r.sent
          ? `Đã gửi ${r.sent} lượt.`
          : 'Chưa gửi được, sẽ thử lại khi có mạng.',
    );
  }

  return (
    <div className="space-y-4">
      <div className="glass p-3">
        <b>{me.user.fullName}</b>
        <div className="text-xs text-muted">{me.user.username}</div>
      </div>

      <section className="space-y-2">
        <h2 className="hud">Thông báo trên máy này</h2>
        <PushToggle app="field" />
      </section>

      <section className="space-y-2">
        <h2 className="hud">Lượt chấm chờ gửi ({queue.length})</h2>
        {queue.length === 0 ? <p className="text-[13px] text-muted">Không có lượt nào đang chờ.</p> : null}
        {queue.map((q) => (
          <div key={q.key} className="glass flex items-center gap-2 p-2.5 text-[13px]">
            <span className="min-w-0 flex-1 truncate">{q.label}</span>
            <span className="text-xs text-muted">{new Date(q.queuedAt).toLocaleTimeString('vi-VN')}</span>
            <button className="btn !px-2 !py-1 text-xs" onClick={() => discardQueued(q.key)}>
              Bỏ
            </button>
          </div>
        ))}
        {queue.length ? (
          <button className="btn" onClick={() => void retry()}>
            Gửi lại ngay
          </button>
        ) : null}
        {msg ? <p className="text-[13px]">{msg}</p> : null}
      </section>

      <section>
        <button className="btn" onClick={() => setPw((p) => !p)}>
          {pw ? 'Đóng' : 'Đổi mật khẩu'}
        </button>
        {pw ? (
          <div className="glass mt-2 p-3">
            <ChangePasswordForm onDone={() => setPw(false)} />
          </div>
        ) : null}
      </section>
      <button className="btn w-full" onClick={() => void logout()}>
        Đăng xuất
      </button>
    </div>
  );
}
