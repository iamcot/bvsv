'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Seg } from '../../../components/antd-inputs';
import { DispatchOrders } from './orders';
import { Reinforcements } from './reinforcements';

type Tab = 'lenh' | 'tang-cuong' | 'lich-su';

/** Điều động nhân sự: lệnh điều động, nhân sự tăng cường và lịch sử, ba thẻ trên một trang (`?tab=`). */
export default function DispatchHub() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}

function Inner() {
  const params = useSearchParams();
  const router = useRouter();
  // Liên kết cũ: ?view=lich-su mở thẻ Lịch sử.
  const raw = params.get('tab') ?? (params.get('view') === 'lich-su' ? 'lich-su' : 'lenh');
  const tab: Tab = raw === 'tang-cuong' || raw === 'lich-su' ? raw : 'lenh';
  const go = (t: Tab) => {
    const next = new URLSearchParams(params.toString());
    next.delete('view');
    next.set('tab', t);
    router.replace(`/quan-tri/dieu-dong?${next}`);
  };
  return (
    <>
      <div className="mb-3">
        <Seg
          value={tab}
          onChange={go}
          options={[
            ['lenh', 'Lệnh điều động'],
            ['tang-cuong', 'Điều động tăng cường'],
            ['lich-su', 'Lịch sử điều động'],
          ]}
        />
      </div>
      {tab === 'tang-cuong' ? <Reinforcements /> : <DispatchOrders history={tab === 'lich-su'} />}
    </>
  );
}
