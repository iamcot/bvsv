'use client';

import { Download, Search, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyRow, PageHeader, Pill } from '../../../components/ui';
import { BRANCH_OPTIONS, EMPLOYEES, STATUS_LABEL, type EmployeeStatus } from '../../../lib/mock';
import { matches } from '../../../lib/text';

const PAGE_SIZE = 15;

export default function EmployeesPage() {
  const [q, setQ] = useState('');
  const [branch, setBranch] = useState('');
  const [region, setRegion] = useState('');
  const [status, setStatus] = useState<'' | EmployeeStatus>('');
  const [page, setPage] = useState(1);

  const regions = [...new Set(BRANCH_OPTIONS.map((b) => b.region))];
  const branches = BRANCH_OPTIONS.filter((b) => !region || b.region === region);

  const rows = useMemo(
    () =>
      EMPLOYEES.filter(
        (e) =>
          (!region || e.regionName === region) &&
          (!branch || e.branchCode === branch) &&
          (!status || e.status === status) &&
          matches(`${e.name} ${e.cccdLast4} ${e.phone} ${e.title} ${e.site ?? ''}`, q),
      ),
    [q, branch, region, status],
  );
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const view = rows.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);
  const reset =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v);
      setPage(1);
    };

  return (
    <>
      <PageHeader
        title="Nhân sự"
        sub={`${rows.length} / ${EMPLOYEES.length} nhân sự. Số CCCD chỉ hiện 4 số cuối theo quyền.`}
        actions={
          <>
            <button className="btn" disabled title="Có ở task P1-13">
              <Upload size={15} /> Nhập từ Excel
            </button>
            <button className="btn" disabled>
              <Download size={15} /> Xuất
            </button>
          </>
        }
      />

      <div className="glass mb-3 grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-[#8a7a4a]" />
          <input
            className="input pl-9"
            placeholder="Tìm tên, SĐT, 4 số CCCD…"
            value={q}
            onChange={(e) => reset(setQ)(e.target.value)}
          />
        </div>
        <select
          className="input"
          value={region}
          onChange={(e) => {
            reset(setRegion)(e.target.value);
            setBranch('');
          }}
        >
          <option value="">Tất cả miền</option>
          {regions.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <select className="input" value={branch} onChange={(e) => reset(setBranch)(e.target.value)}>
          <option value="">Tất cả chi nhánh</option>
          {branches.map((b) => (
            <option key={b.code} value={b.code}>
              {b.name}
            </option>
          ))}
        </select>
        <select
          className="input"
          value={status}
          onChange={(e) => reset(setStatus)(e.target.value as '' | EmployeeStatus)}
        >
          <option value="">Mọi trạng thái</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v.text}
            </option>
          ))}
        </select>
      </div>

      {/* Bảng (màn hình rộng) */}
      <div className="glass hidden overflow-x-auto md:block">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {[
                'Họ tên',
                'Mã NV (CCCD)',
                'SĐT',
                'Chức danh',
                'Chi nhánh',
                'Mục tiêu',
                'Loại',
                'Khuôn mặt',
                'Trạng thái',
              ].map((h) => (
                <th key={h} className="th">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map((e) => (
              <tr key={e.id} className="hover:bg-brand-500/5">
                <td className="td font-semibold">{e.name}</td>
                <td className="td font-mono text-xs">{e.code}</td>
                <td className="td font-mono text-xs">{e.phone}</td>
                <td className="td">{e.title}</td>
                <td className="td">{e.branchName}</td>
                <td className="td text-[#6b5d33]">{e.site ?? '–'}</td>
                <td className="td">
                  {e.kind === 'seasonal' ? <Pill cls="p-warn">Thời vụ</Pill> : 'Chính thức'}
                </td>
                <td className="td">
                  <Pill cls={e.face === 'registered' ? 'p-ok' : 'p-idle'}>
                    {e.face === 'registered' ? 'Đã đăng ký' : 'Chưa'}
                  </Pill>
                </td>
                <td className="td">
                  <Pill cls={STATUS_LABEL[e.status].cls}>{STATUS_LABEL[e.status].text}</Pill>
                </td>
              </tr>
            ))}
            {view.length === 0 ? <EmptyRow colSpan={9} /> : null}
          </tbody>
        </table>
      </div>

      {/* Thẻ (điện thoại) */}
      <ul className="space-y-2 md:hidden">
        {view.map((e) => (
          <li key={e.id} className="glass p-3">
            <div className="flex items-start gap-2">
              <div>
                <div className="font-semibold">{e.name}</div>
                <div className="font-mono text-xs text-[#6b5d33]">{e.code}</div>
              </div>
              <span className="ml-auto">
                <Pill cls={STATUS_LABEL[e.status].cls}>{STATUS_LABEL[e.status].text}</Pill>
              </span>
            </div>
            <div className="mt-2 text-[13px] text-[#4a3f1a]">
              {e.title} · {e.branchName}
            </div>
            {e.site ? <div className="text-xs text-[#6b5d33]">{e.site}</div> : null}
          </li>
        ))}
        {view.length === 0 ? (
          <li className="glass p-6 text-center text-[#6b5d33]">Không có kết quả phù hợp.</li>
        ) : null}
      </ul>

      <div className="mt-3 flex items-center justify-between text-[13px]">
        <span className="font-mono text-xs text-[#6b5d33]">
          Trang {cur}/{pages}
        </span>
        <div className="flex gap-2">
          <button className="btn" disabled={cur <= 1} onClick={() => setPage(cur - 1)}>
            Trước
          </button>
          <button className="btn" disabled={cur >= pages} onClick={() => setPage(cur + 1)}>
            Sau
          </button>
        </div>
      </div>
    </>
  );
}
