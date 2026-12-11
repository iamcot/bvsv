'use client';

import { useWorkUnit } from '../../../components/work-unit';
import { Pencil, Plus, Search, Upload } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { EmployeeCreateForm, EmployeeEditForm } from '../../../components/catalog/employee-form';
import { EmptyRow, PageHeader, Pill } from '../../../components/ui';
import { apiFetch } from '../../../lib/auth';
import { useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';

const PAGE_SIZE = 20;

type Status = 'active' | 'suspended' | 'resigned' | 'abandoned';
type Person = {
  id: string;
  code: string;
  name: string;
  cccdLast4: string;
  phone: string | null;
  title: string | null;
  kind: 'official' | 'probation' | 'seasonal';
  status: Status;
  face: 'none' | 'registered';
  hasPhoto?: boolean;
  unit: { code: string; name: string; region: string | null };
  site: { name: string; group: string | null } | null;
};
type Unit = { code: string; name: string; region: string | null };

const STATUS_LABEL: Record<Status, { text: string; cls: string }> = {
  active: { text: 'Đang làm', cls: 'p-ok' },
  suspended: { text: 'Tạm ngưng', cls: 'p-warn' },
  resigned: { text: 'Đã nghỉ', cls: 'p-idle' },
  abandoned: { text: 'Nghỉ ngang', cls: 'p-bad' },
};

/** Mã hiển thị che giữa: chỉ lộ 4 số cuối (mã NV theo CCCD, che theo quyền). */
const maskCode = (last4: string) => `••••••••${last4}`;
const siteLabel = (s: Person['site']) => (s ? [s.group, s.name].filter(Boolean).join(' · ') : null);

type Account = { id: string; username: string; status: 'active' | 'locked' };

export default function EmployeesPage() {
  const { can } = useAuth();
  const canWrite = can('people.write');
  const [tick, setTick] = useState(0);
  const [dialog, setDialog] = useState<{ t: 'create' } | { t: 'edit'; id: string } | null>(null);
  const canUsers = can('users.read');
  // Tài khoản theo nhân viên: lấy tối đa 200 tài khoản trong phạm vi để đánh dấu cột "Tài khoản".
  const accounts = useApi<{ items: (Account & { employeeId: string | null })[] }>(
    canUsers ? '/api/users?pageSize=200' : null,
  );
  const accountOf = new Map<string, Account>(
    (accounts.data?.items ?? []).filter((u) => u.employeeId).map((u) => [u.employeeId as string, u]),
  );
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const { scoped, unitId: workUnit } = useWorkUnit();
  const [unit, setUnit] = useState('');
  const [status, setStatus] = useState<'' | Status>('');
  const [page, setPage] = useState(1);
  const [units, setUnits] = useState<Unit[]>([]);
  const [data, setData] = useState<{ total: number; items: Person[] }>({ total: 0, items: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiFetch(scoped('/api/people/units'));
        if (res.ok) setUnits((await res.json()) as Unit[]);
      } catch {
        /* bộ lọc chi nhánh không bắt buộc */
      }
    })();
  }, [scoped]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError('');
      try {
        const qs = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
        if (debounced) qs.set('q', debounced);
        if (unit) qs.set('unit', unit);
        if (status) qs.set('status', status);
        if (workUnit) qs.set('workUnit', workUnit);
        const res = await apiFetch(`/api/people?${qs}`);
        if (!res.ok)
          throw new Error(
            res.status === 403 ? 'Bạn không có quyền xem nhân sự.' : 'Không tải được danh sách.',
          );
        const json = (await res.json()) as { total: number; items: Person[] };
        if (!cancelled) setData(json);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Không tải được danh sách.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [debounced, unit, status, page, tick, workUnit]);

  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const view = data.items;
  const reset =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v);
      setPage(1);
    };

  return (
    <>
      <PageHeader
        scoped
        title="Nhân sự"
        sub={`${data.total} nhân sự trong phạm vi của bạn. Số CCCD chỉ hiện 4 số cuối theo quyền.`}
        actions={
          <>
            {canWrite ? (
              <button className="btn btn-accent" onClick={() => setDialog({ t: 'create' })}>
                <Plus size={15} /> Thêm nhân sự
              </button>
            ) : null}
            <Link className="btn" href="/quan-tri/nhap-excel">
              <Upload size={15} /> Nhập từ Excel
            </Link>
          </>
        }
      />
      {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}

      <div className="glass mb-3 grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
          <input
            className="input pl-9"
            placeholder="Tìm tên, SĐT, 4 số CCCD…"
            value={q}
            onChange={(e) => reset(setQ)(e.target.value)}
          />
        </div>
        <Select className="input" value={unit} onChange={(e) => reset(setUnit)(e.target.value)}>
          <option value="">Tất cả chi nhánh</option>
          {units.map((b) => (
            <option key={b.code} value={b.code}>
              {b.region ? `${b.region} · ` : ''}
              {b.name}
            </option>
          ))}
        </Select>
        <Select
          className="input"
          value={status}
          onChange={(e) => reset(setStatus)(e.target.value as '' | Status)}
        >
          <option value="">Mọi trạng thái</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v.text}
            </option>
          ))}
        </Select>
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
                ...(canUsers ? ['Tài khoản'] : []),
                ...(canWrite ? [''] : []),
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
                <td className="td font-semibold">
                  {e.name}
                  {e.hasPhoto === false ? (
                    canWrite ? (
                      <button
                        className="ml-2 text-[11px] font-normal text-amber-700 underline"
                        onClick={() => setDialog({ t: 'edit', id: e.id })}
                        title="Mở hồ sơ để tải ảnh chân dung"
                      >
                        chưa có ảnh
                      </button>
                    ) : (
                      <span className="ml-2 text-[11px] font-normal text-amber-700">chưa có ảnh</span>
                    )
                  ) : null}
                </td>
                <td className="td font-mono text-xs">{maskCode(e.cccdLast4)}</td>
                <td className="td font-mono text-xs">{e.phone ?? '–'}</td>
                <td className="td">{e.title ?? '–'}</td>
                <td className="td">{e.unit.name}</td>
                <td className="td text-muted">{siteLabel(e.site) ?? '–'}</td>
                <td className="td">
                  {e.kind === 'seasonal' ? (
                    <Pill cls="p-warn">Thời vụ</Pill>
                  ) : e.kind === 'probation' ? (
                    'Thử việc'
                  ) : (
                    'Chính thức'
                  )}
                </td>
                <td className="td">
                  <Pill cls={e.face === 'registered' ? 'p-ok' : 'p-idle'}>
                    {e.face === 'registered' ? 'Đã đăng ký' : 'Chưa'}
                  </Pill>
                </td>
                <td className="td">
                  <Pill cls={STATUS_LABEL[e.status].cls}>{STATUS_LABEL[e.status].text}</Pill>
                </td>
                {canUsers ? (
                  <td className="td whitespace-nowrap">
                    {accountOf.get(e.id) ? (
                      <Link
                        href={`/quan-tri/tai-khoan?user=${accountOf.get(e.id)!.id}`}
                        className="font-mono text-xs underline"
                      >
                        {accountOf.get(e.id)!.username}
                      </Link>
                    ) : can('users.write') && e.status === 'active' ? (
                      <Link
                        href={`/quan-tri/tai-khoan?employee=${e.id}&name=${encodeURIComponent(e.name)}`}
                        className="btn !px-2 !py-1"
                      >
                        Tạo tài khoản
                      </Link>
                    ) : (
                      '–'
                    )}
                  </td>
                ) : null}
                {canWrite ? (
                  <td className="td">
                    <button
                      className="btn !px-2 !py-1"
                      onClick={() => setDialog({ t: 'edit', id: e.id })}
                      aria-label={`Sửa ${e.name}`}
                    >
                      <Pencil size={13} />
                    </button>
                  </td>
                ) : null}
              </tr>
            ))}
            {view.length === 0 && !loading ? (
              <EmptyRow colSpan={9 + (canUsers ? 1 : 0) + (canWrite ? 1 : 0)} />
            ) : null}
          </tbody>
        </table>
      </div>

      {/* Thẻ (điện thoại) */}
      <ul className="space-y-2 md:hidden">
        {view.map((e) => (
          <li key={e.id} className="glass p-3">
            <div className="flex items-start gap-2">
              <div>
                <div className="font-semibold">
                  {e.name}
                  {e.hasPhoto === false ? (
                    <span className="ml-2 text-[11px] font-normal text-amber-700">chưa có ảnh</span>
                  ) : null}
                </div>
                <div className="font-mono text-xs text-muted">{maskCode(e.cccdLast4)}</div>
              </div>
              <span className="ml-auto">
                <Pill cls={STATUS_LABEL[e.status].cls}>{STATUS_LABEL[e.status].text}</Pill>
              </span>
            </div>
            <div className="mt-2 text-[13px] text-soft">
              {e.title ?? '–'} · {e.unit.name}
            </div>
            {e.site ? <div className="text-xs text-muted">{siteLabel(e.site)}</div> : null}
            {canWrite ? (
              <button className="btn mt-2 !px-2 !py-1" onClick={() => setDialog({ t: 'edit', id: e.id })}>
                <Pencil size={13} /> Sửa
              </button>
            ) : null}
          </li>
        ))}
        {view.length === 0 ? (
          <li className="glass p-6 text-center text-muted">Không có kết quả phù hợp.</li>
        ) : null}
      </ul>

      <div className="mt-3 flex items-center justify-between text-[13px]">
        <span className="font-mono text-xs text-muted">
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
      {dialog?.t === 'create' ? (
        <EmployeeCreateForm
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            setTick((t) => t + 1);
          }}
        />
      ) : null}
      {dialog?.t === 'edit' ? (
        <EmployeeEditForm
          employeeId={dialog.id}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            setTick((t) => t + 1);
          }}
          onRefresh={() => setTick((t) => t + 1)}
        />
      ) : null}
    </>
  );
}
