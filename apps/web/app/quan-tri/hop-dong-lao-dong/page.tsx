'use client';

import { useSearchParams } from 'next/navigation';
import { useBadgeTab, withCount } from '../../../components/badges';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { EmployeePicker, type EmployeeOption } from '../../../components/employee-picker';
import { Modal } from '../../../components/form';
import { CONTRACT_TYPE, LaborContractsDialog } from '../../../components/hr/hr-dialogs';
import { Select } from '../../../components/select';
import { EmptyRow, PageHeader, Pager, StateNote, TableCard } from '../../../components/ui';
import { useWorkUnit } from '../../../components/work-unit';
import { useApi } from '../../../lib/use-api';

type Row = {
  id: string;
  contractNo: string;
  type: keyof typeof CONTRACT_TYPE;
  startDate: string;
  endDate: string | null;
  daysLeft: number;
  employee: { id: string; fullName: string };
};
const PAGE_SIZE = 20;
const fmt = (d: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '–');

/** Hợp đồng lao động sắp hết hạn (mốc 30/60/90 ngày): thêm, gia hạn (thêm HĐ mới) hoặc chấm dứt ngay tại đây. */
export default function LaborContractsPage() {
  const qDays = useSearchParams().get('days');
  const [days, setDays] = useState(qDays ?? '90');
  useEffect(() => {
    if (qDays) setDays(qDays);
  }, [qDays]);
  const canWrite = useAuth().can('people.write');
  const [pick, setPick] = useState(false);
  const [who, setWho] = useState<{ id: string; name: string } | null>(null);
  const [found, setFound] = useState<EmployeeOption | null>(null);
  const n30 = useBadgeTab('d30');
  const [page, setPage] = useState(1);
  const { scoped } = useWorkUnit();
  const res = useApi<{ total: number; items: Row[] }>(
    scoped(`/api/labor-contracts/expiring?days=${days}&page=${page}&pageSize=${PAGE_SIZE}`),
  );
  const items = res.data?.items ?? [];
  const pages = Math.max(1, Math.ceil((res.data?.total ?? 0) / PAGE_SIZE));
  return (
    <>
      <PageHeader
        scoped
        title="Hợp đồng lao động"
        sub="Hợp đồng còn hiệu lực sắp hết hạn. Hệ thống tự nhắc hành chính chi nhánh ở mốc 90, 60 và 30 ngày."
        actions={
          canWrite ? (
            <button className="btn btn-accent" onClick={() => setPick(true)}>
              Thêm hợp đồng
            </button>
          ) : null
        }
      />
      <StateNote loading={res.loading && !res.data} error={res.error} />
      <TableCard
        title="Sắp hết hạn"
        count={res.data?.total}
        toolbar={
          <Select
            className="input !w-48"
            value={days}
            onChange={(e) => (setDays(e.target.value), setPage(1))}
          >
            <option value="30">{withCount('Trong 30 ngày', n30)}</option>
            <option value="60">Trong 60 ngày</option>
            <option value="90">Trong 90 ngày</option>
            <option value="365">Trong 1 năm</option>
          </Select>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {['Nhân viên', 'Số HĐ', 'Loại', 'Từ ngày', 'Đến ngày', 'Còn lại', ''].map((h) => (
                  <th key={h} className="th">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td className="td font-semibold">{c.employee.fullName}</td>
                  <td className="td">{c.contractNo}</td>
                  <td className="td">{CONTRACT_TYPE[c.type]}</td>
                  <td className="td">{fmt(c.startDate)}</td>
                  <td className="td">{fmt(c.endDate)}</td>
                  <td className={`td ${c.daysLeft <= 30 ? 'font-semibold text-red-700' : ''}`}>
                    {c.daysLeft} ngày
                  </td>
                  <td className="td whitespace-nowrap text-right">
                    <button
                      className="btn !px-2 !py-1"
                      onClick={() => setWho({ id: c.employee.id, name: c.employee.fullName })}
                    >
                      {canWrite ? 'Gia hạn / chấm dứt' : 'Xem hợp đồng'}
                    </button>
                  </td>
                </tr>
              ))}
              {res.data && items.length === 0 ? (
                <EmptyRow colSpan={7} text="Không có hợp đồng sắp hết hạn." />
              ) : null}
            </tbody>
          </table>
        </div>
        <Pager page={Math.min(page, pages)} pages={pages} onChange={setPage} />
      </TableCard>
      {pick ? (
        <Modal
          title="Thêm hợp đồng lao động: chọn nhân viên"
          onClose={() => (setPick(false), setFound(null))}
        >
          <EmployeePicker value={found} onChange={setFound} />
          <div className="mt-3 flex justify-end">
            <button
              className="btn btn-accent"
              disabled={!found}
              onClick={() => {
                if (!found) return;
                setWho({ id: found.id, name: found.fullName });
                setPick(false);
                setFound(null);
              }}
            >
              Tiếp tục
            </button>
          </div>
        </Modal>
      ) : null}
      {who ? (
        <LaborContractsDialog
          employeeId={who.id}
          name={who.name}
          canWrite={canWrite}
          onClose={() => {
            setWho(null);
            res.reload();
          }}
        />
      ) : null}
    </>
  );
}
