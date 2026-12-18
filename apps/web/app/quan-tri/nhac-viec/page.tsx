'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { FieldTypeManager } from '../../../components/reminders/field-type-manager';
import { ReminderPanel } from '../../../components/reminders/reminder-panel';
import { PageHeader } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';

type Cfg = {
  includeAdmins: boolean;
  userIds: string[];
  users: { id: string; username: string; fullName: string; isAdmin: boolean }[];
};

/** Người nhận nhắc việc chung: admin (bật/tắt) + những tài khoản được chọn. Chỉ admin xem và sửa. */
function RecipientConfig() {
  const { data, reload } = useApi<Cfg>('/api/reminder-config');
  const [includeAdmins, setIncludeAdmins] = useState(true);
  const [userIds, setUserIds] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!data) return;
    setIncludeAdmins(data.includeAdmins);
    setUserIds(data.userIds);
  }, [data]);

  async function save() {
    setMsg('');
    const e = await sendJson('PUT', '/api/reminder-config', { includeAdmins, userIds });
    setErr(e ?? '');
    if (!e) {
      setMsg('Đã lưu người nhận.');
      reload();
    }
  }
  const toggle = (id: string) => setUserIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const admins = (data?.users ?? []).filter((u) => u.isAdmin).length;

  return (
    <section className="glass mb-4 space-y-3 p-4 lg:p-5">
      <h2 className="text-base font-semibold">Người nhận nhắc việc</h2>
      <p className="text-[13px] text-muted">
        Mọi việc nhắc (trừ khi tắt “gửi cho người nhận chung” ở từng việc) được gửi vào chuông và thông báo
        đẩy của những người dưới đây. Từng việc có thể thêm người nhận riêng.
      </p>
      <label className="flex items-center gap-2 text-[14px]">
        <input type="checkbox" checked={includeAdmins} onChange={(e) => setIncludeAdmins(e.target.checked)} />
        Luôn gửi cho tài khoản admin ({admins} tài khoản)
      </label>
      <div className="max-h-56 space-y-1 overflow-auto rounded border border-slate-200 p-2">
        {(data?.users ?? []).map((u) => (
          <label key={u.id} className="flex items-center gap-2 text-[14px]">
            <input type="checkbox" checked={userIds.includes(u.id)} onChange={() => toggle(u.id)} />
            {u.fullName} <span className="text-muted">({u.username})</span>
          </label>
        ))}
      </div>
      {err ? (
        <p role="alert" className="text-[14px] text-red-700">
          {err}
        </p>
      ) : null}
      {msg ? <p className="text-[14px]">{msg}</p> : null}
      <button className="btn btn-accent" onClick={() => void save()}>
        Lưu người nhận
      </button>
    </section>
  );
}

/** Nhắc việc chung: sinh nhật khách hàng (từ hồ sơ khách) và các việc nhập tay, nhắc trước X ngày/giờ. */
export default function RemindersPage() {
  const { can } = useAuth();
  return (
    <>
      <PageHeader
        title="Nhắc việc"
        sub="Sinh nhật khách hàng và các việc cần nhớ. Mỗi việc có nội dung, ngày giờ, nhắc trước bao nhiêu ngày/giờ; đến giờ hệ thống gửi thông báo trong ứng dụng và đẩy lên máy cho admin và những người được cấu hình. Ngày sinh và các thông tin khác nhập ở Danh mục khách hàng > nút Hồ sơ; trường kiểu ngày bật “Nhắc lịch” sẽ hiện ở đây."
      />
      {can('reminders.config') ? <RecipientConfig /> : null}
      {can('customers.fields') ? <FieldTypeManager /> : null}
      <section className="glass p-4 lg:p-5">
        <ReminderPanel canWrite={can('sites.write')} showSubject />
      </section>
    </>
  );
}
