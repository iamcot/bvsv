'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Seg } from '../../../components/antd-inputs';
import { DispatchOrders } from './orders';
import { Reinforcements } from './reinforcements';

type Tab = 'lenh' | 'tang-cuong';

/** Điều động nhân sự: lệnh điều động (kèm lịch sử, có bộ lọc) và nhân sự tăng cường, hai thẻ trên một trang (`?tab=`). */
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
  const tab: Tab = params.get('tab') === 'tang-cuong' ? 'tang-cuong' : 'lenh';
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
          ]}
        />
      </div>
      {tab === 'tang-cuong' ? <Reinforcements /> : <DispatchOrders />}
    </>
  );
}
