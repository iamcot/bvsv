'use client';

import { useActionError } from '../../../components/ui';

import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { StatusList } from '../../../components/hr/status-list';
import { sendJson } from '../../../lib/use-api';

/** Nhân sự dự phòng: đã duyệt nhưng chưa gắn biên chế, sẵn sàng điều đến mục tiêu khi cần. */
export default function StandbyPage() {
  const { can } = useAuth();
  const [err, setErr] = useActionError();
  const [tick, setTick] = useState(0);
  async function activate(id: string) {
    const error = await sendJson('PATCH', `/api/employees/${id}`, { status: 'active' });
    setErr(error ?? '');
    setTick((t) => t + 1);
  }
  return (
    <>
      <StatusList
        title="Nhân sự dự phòng"
        sub="Nhân sự đã duyệt, chưa gắn biên chế hay ca. Chuyển sang đang làm khi điều đến mục tiêu."
        status="standby"
        refreshKey={tick}
        empty="Chưa có nhân sự dự phòng."
        rowActions={(p) =>
          can('people.write') ? (
            <button className="btn btn-accent !px-2 !py-1" onClick={() => void activate(p.id)}>
              Chuyển sang đang làm
            </button>
          ) : null
        }
      />
      {err ? (
        <p role="alert" className="mt-2 text-[13px] text-red-700">
          {err}
        </p>
      ) : null}
    </>
  );
}
