'use client';

import { Alert, Card, Space } from 'antd';
import type { ReactNode } from 'react';
import { useAuth } from '../auth-provider';
import { MonthInput } from '../antd-inputs';
import { todayVN } from '../../lib/report';

export { vnd } from '../../lib/contracts';

/** Tháng mặc định: tháng hiện tại theo giờ Việt Nam. */
export const thisMonth = () => todayVN().slice(0, 7);
export const pct = (r: number | null | undefined) => (r == null ? '—' : `${(r * 100).toFixed(1)}%`);
export const hours = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 2 });

/** Chỉ người có quyền lương/chi phí (`payroll.read`) vào được các màn nhóm 08. */
export function PayrollGuard({ children }: { children: ReactNode }) {
  const { can } = useAuth();
  if (!can('payroll.read'))
    return <Alert type="warning" showIcon message="Bạn chưa có quyền xem tiền lương và chi phí." />;
  return <>{children}</>;
}

export function MonthBar({
  month,
  setMonth,
  children,
}: {
  month: string;
  setMonth: (m: string) => void;
  children?: ReactNode;
}) {
  return (
    <Card style={{ marginBottom: 16 }} styles={{ body: { padding: 16 } }}>
      <Space wrap size="middle">
        <MonthInput value={month} onChange={(v) => v && setMonth(v)} />
        {children}
      </Space>
    </Card>
  );
}
