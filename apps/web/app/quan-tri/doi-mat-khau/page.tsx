'use client';

import { useState } from 'react';
import { ChangePasswordForm } from '../../../components/change-password-form';
import { PageHeader } from '../../../components/ui';

export default function ChangePasswordPage() {
  const [done, setDone] = useState(false);
  return (
    <>
      <PageHeader
        title="Đổi mật khẩu"
        sub="Các thiết bị và phiên đăng nhập khác sẽ bị đăng xuất sau khi đổi."
      />
      <div className="glass max-w-md p-4 lg:p-5">
        {done ? (
          <p className="text-[14px] text-green-800">Đã đổi mật khẩu.</p>
        ) : (
          <ChangePasswordForm onDone={() => setDone(true)} />
        )}
      </div>
    </>
  );
}
