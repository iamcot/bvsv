'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { FieldAlerts } from '../../../components/field/alerts-panel';
import { HandoverPanel } from '../../../components/field/handover-panel';
import { FieldDispatch } from '../../../components/field/dispatch-panel';
import { FieldRequests } from '../../../components/field/requests-panel';
import { LeaveForm, SwapForm } from '../../../components/field/schedule-forms';
import { StateNote } from '../../../components/ui';
import type { StaffData } from '../../../lib/staff';
import { useApi } from '../../../lib/use-api';

const TABS = [
  { key: 'nghi', label: 'Xin nghỉ', perm: 'requests.write' },
  { key: 'doi-ca', label: 'Đổi ca', perm: 'requests.write' },
  { key: 'don', label: 'Đơn', perm: 'requests.write' },
  { key: 'dieu-dong', label: 'Điều động', perm: 'dispatch.write' },
  { key: 'ban-giao', label: 'Bàn giao ca', perm: 'attendance.write' },
  { key: 'canh-bao', label: 'Cảnh báo', perm: 'alerts.read' },
] as const;

/**
 * Trang Thao tác của cán bộ chỉ huy: gom xin nghỉ, đổi ca, đơn (giải trình + theo dõi duyệt), điều động, cảnh báo.
 * Cán bộ thao tác thay cho nhân viên mình phụ trách, và cho chính mình. `?tab=` chọn mục, `?emp=` chọn sẵn nhân viên.
 */
function Ops() {
  const { can } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const q = useSearchParams();
  const tabs = TABS.filter((t) => can(t.perm));
  const tab = tabs.find((t) => t.key === q.get('tab'))?.key ?? tabs[0]?.key;
  const emp = q.get('emp') ?? undefined;
  const needStaff = tab === 'nghi' || tab === 'doi-ca';
  const staff = useApi<StaffData>(needStaff && can('roster.read') ? '/api/staff/mine' : null);
  const go = (key: string) => {
    const n = new URLSearchParams(q.toString());
    n.set('tab', key);
    if (key !== 'dieu-dong')
      ['new', 'site', 'date', 'shift', 'reason', 'from', 'fromLabel'].forEach((k) => n.delete(k));
    router.replace(`${path}?${n.toString()}`);
  };

  if (!tabs.length) return <p className="text-[13px] text-muted">Tài khoản chưa có thao tác nào.</p>;
  return (
    <div className="space-y-3">
      <h1 className="text-[17px] font-extrabold">Thao tác</h1>
      <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={t.key === tab}
            onClick={() => go(t.key)}
            className={`shrink-0 rounded-md border px-3 py-1.5 text-[12.5px] ${t.key === tab ? 'seg-on font-bold' : 'border-[var(--c-line)]'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {needStaff ? (
        <>
          <StateNote loading={staff.loading && !staff.data} error={staff.error} />
          {staff.data ? (
            tab === 'nghi' ? (
              <LeaveForm data={staff.data} initialEmployee={emp} onDone={staff.reload} />
            ) : (
              <SwapForm data={staff.data} initialEmployee={emp} onDone={staff.reload} />
            )
          ) : null}
          {staff.data ? (
            <button className="text-[13px] underline" onClick={() => go('don')}>
              Xem các đơn đã gửi và trạng thái duyệt →
            </button>
          ) : null}
        </>
      ) : null}
      {tab === 'don' ? <FieldRequests /> : null}
      {tab === 'dieu-dong' ? <FieldDispatch /> : null}
      {tab === 'ban-giao' ? <HandoverPanel /> : null}
      {tab === 'canh-bao' ? <FieldAlerts /> : null}
    </div>
  );
}

export default function OpsPage() {
  return (
    <Suspense fallback={null}>
      <Ops />
    </Suspense>
  );
}
