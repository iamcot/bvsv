'use client';

import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { EmployeePicker, type EmployeeOption } from '../../../components/employee-picker';
import { Modal } from '../../../components/form';
import { END_REASON, TerminateDialog } from '../../../components/hr/hr-dialogs';
import { Select } from '../../../components/select';
import { EmptyRow, PageHeader, Pager, StateNote, TableCard } from '../../../components/ui';
import { useWorkUnit } from '../../../components/work-unit';
import { useApi } from '../../../lib/use-api';

type Row = {
  employeeId: string;
  fullName: string;
  code: string;
  orgUnit: string | { name: string } | null;
  startDate: string;
  endDate: string;
  endReason: keyof typeof END_REASON | null;
  note: string | null;
};
const PAGE_SIZE = 20;
const fmt = (d: string) => d.slice(0, 10).split('-').reverse().join('/');

/** Nhân sự nghỉ việc: các kỳ làm việc đã đóng, lọc theo thời gian và lý do. */
export default function ResignedPage() {
  const canWrite = useAuth().can('people.write');
  const [pick, setPick] = useState(false);
  const [who, setWho] = useState<EmployeeOption | null>(null);
  const [q, setQ] = useState('');
  const [reason, setReason] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const { scoped } = useWorkUnit();
  const qs = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (q.trim()) qs.set('q', q.trim());
  if (reason) qs.set('reason', reason);
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  const res = useApi<{ total: number; items: Row[] }>(scoped(`/api/employees/resigned?${qs}`));
  const items = res.data?.items ?? [];
  const pages = Math.max(1, Math.ceil((res.data?.total ?? 0) / PAGE_SIZE));
  const reset = (fn: () => void) => (fn(), setPage(1));

  return (
    <>
      <PageHeader
        scoped
        title="Nhân sự nghỉ việc"
        sub="Các kỳ làm việc đã đóng, kèm ngày nghỉ và lý do. Người quay lại làm thì tiếp nhận hồ sơ mới ở mục Tiếp nhận nhân sự mới."
        actions={
          canWrite ? (
            <button className="btn btn-accent" onClick={() => setPick(true)}>
              Ghi nhận nghỉ việc
            </button>
          ) : null
        }
      />
      <StateNote loading={res.loading && !res.data} error={res.error} />
      <TableCard
        title="Danh sách nghỉ việc"
        count={res.data?.total}
        search={q}
        onSearch={(v) => reset(() => setQ(v))}
        searchPlaceholder="Tìm tên, mã…"
        toolbar={
          <>
            <Select
              className="input !w-48"
              value={reason}
              onChange={(e) => reset(() => setReason(e.target.value))}
            >
              <option value="">Mọi lý do</option>
              {Object.entries(END_REASON).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
            <input
              type="date"
              className="input !w-40"
              value={from}
              onChange={(e) => reset(() => setFrom(e.target.value))}
              aria-label="Từ ngày"
            />
            <input
              type="date"
              className="input !w-40"
              value={to}
              onChange={(e) => reset(() => setTo(e.target.value))}
              aria-label="Đến ngày"
            />
          </>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {['Họ tên', 'Mã NV', 'Đơn vị', 'Ngày vào', 'Ngày nghỉ', 'Lý do', 'Ghi chú'].map((h) => (
                  <th key={h} className="th">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((r, i) => (
                <tr key={`${r.employeeId}-${i}`}>
                  <td className="td font-semibold">{r.fullName}</td>
                  <td className="td font-mono text-xs">{r.code}</td>
                  <td className="td">
                    {typeof r.orgUnit === 'string' ? r.orgUnit : (r.orgUnit?.name ?? '–')}
                  </td>
                  <td className="td">{fmt(r.startDate)}</td>
                  <td className="td">{fmt(r.endDate)}</td>
                  <td className="td">{r.endReason ? END_REASON[r.endReason] : '–'}</td>
                  <td className="td text-soft">{r.note ?? ''}</td>
                </tr>
              ))}
              {res.data && items.length === 0 ? <EmptyRow colSpan={7} /> : null}
            </tbody>
          </table>
        </div>
        <Pager page={Math.min(page, pages)} pages={pages} onChange={setPage} />
      </TableCard>
      {pick && !who ? (
        <Modal title="Ghi nhận nghỉ việc: chọn nhân viên" onClose={() => setPick(false)}>
          <EmployeePicker value={who} onChange={setWho} />
        </Modal>
      ) : null}
      {pick && who ? (
        <TerminateDialog
          employeeId={who.id}
          name={who.fullName}
          onClose={() => (setPick(false), setWho(null))}
          onSaved={() => {
            setPick(false);
            setWho(null);
            res.reload();
          }}
        />
      ) : null}
    </>
  );
}
