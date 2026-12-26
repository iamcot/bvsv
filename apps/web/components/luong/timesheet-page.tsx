'use client';

import { Alert, Card, Statistic, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { useApi } from '../../lib/use-api';
import { useWorkUnit } from '../work-unit';
import { hours, MonthBar, PayrollGuard, thisMonth } from './common';

type Row = {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  orgUnitName: string;
  workDays: number;
  staffDays: number;
  workedHours: number;
  nightHours: number;
  holidayExtraHours: number;
  unlockedDays: number;
  sites: number;
};
type Res = { rows: Row[]; totals: { employees: number; workedHours: number; unlockedDays: number } };

/** Công tính lương: tổng hợp công đã chốt trong tháng của từng nhân viên (đầu vào của bảng lương). */
export function PayrollTimesheetPage() {
  const [month, setMonth] = useState(thisMonth());
  const { scoped } = useWorkUnit();
  const res = useApi<Res>(scoped(`/api/payroll/timesheet?month=${month}`));
  const t = res.data?.totals;
  return (
    <PayrollGuard>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Công tính lương
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        Giờ công, giờ đêm, giờ ngày lễ lấy từ công ngày. Ngày công chưa khóa vẫn hiện nhưng bảng lương chưa
        duyệt được cho tới khi khóa hết. Công tự chấm là số ngày cán bộ, nhân viên tự chấm trên điện thoại;
        bảng lương không tự tính tiền từ cột này.
      </Typography.Paragraph>
      <MonthBar month={month} setMonth={setMonth} />
      {res.error ? <Alert type="error" showIcon message={res.error} style={{ marginBottom: 16 }} /> : null}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))',
          gap: 16,
          marginBottom: 16,
        }}
      >
        <Card size="small">
          <Statistic title="Nhân viên có công" value={t?.employees ?? 0} />
        </Card>
        <Card size="small">
          <Statistic title="Tổng giờ công" value={t ? hours(t.workedHours) : 0} />
        </Card>
        <Card size="small">
          <Statistic
            title="Ngày công chưa khóa"
            value={t?.unlockedDays ?? 0}
            valueStyle={t?.unlockedDays ? { color: '#d4380d' } : undefined}
          />
        </Card>
      </div>
      <Card styles={{ body: { padding: 0 } }} style={{ overflow: 'hidden' }}>
        <Table<Row>
          rowKey="employeeId"
          size="middle"
          loading={res.loading}
          dataSource={res.data?.rows ?? []}
          pagination={{ pageSize: 50, showSizeChanger: false }}
          scroll={{ x: 900 }}
          columns={[
            { title: 'Mã NV', dataIndex: 'employeeCode' },
            {
              title: 'Họ tên',
              dataIndex: 'employeeName',
              sorter: (a, b) => a.employeeName.localeCompare(b.employeeName),
            },
            { title: 'Đơn vị', dataIndex: 'orgUnitName' },
            {
              title: 'Ngày công',
              dataIndex: 'workDays',
              align: 'right',
              sorter: (a, b) => a.workDays - b.workDays,
            },
            {
              title: 'Công tự chấm',
              dataIndex: 'staffDays',
              align: 'right',
              sorter: (a, b) => a.staffDays - b.staffDays,
              render: (v: number) => v || '—',
            },
            {
              title: 'Giờ công',
              dataIndex: 'workedHours',
              align: 'right',
              sorter: (a, b) => a.workedHours - b.workedHours,
              render: (v: number) => hours(v),
            },
            { title: 'Giờ đêm', dataIndex: 'nightHours', align: 'right', render: (v: number) => hours(v) },
            {
              title: 'Giờ lễ (cộng thêm)',
              dataIndex: 'holidayExtraHours',
              align: 'right',
              render: (v: number) => hours(v),
            },
            { title: 'Số mục tiêu', dataIndex: 'sites', align: 'right' },
            {
              title: 'Chưa khóa',
              dataIndex: 'unlockedDays',
              align: 'right',
              render: (v: number) => (v ? <Tag color="orange">{v} ngày</Tag> : '—'),
            },
          ]}
        />
      </Card>
    </PayrollGuard>
  );
}
