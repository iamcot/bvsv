'use client';

import { useWorkUnit } from '../../../components/work-unit';
import { Pencil, Plus, QrCode, Upload } from 'lucide-react';
import Link from 'next/link';
import { RightOutlined } from '@ant-design/icons';
import { Segmented } from 'antd';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { EmployeeEditForm } from '../../../components/catalog/employee-form';
import { EmptyRow, PageHeader, Pager, Pill, StateNote, TableCard } from '../../../components/ui';
import { apiFetch } from '../../../lib/auth';
import { useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';
import { QrCardDialog } from '../../../components/hr/qr-card-dialog';
import { TransferDialog } from '../../../components/hr/transfer-dialog';
import { LaborContractsDialog, PhysicalDialog, TerminateDialog } from '../../../components/hr/hr-dialogs';

const PAGE_SIZE = 20;

type Status = 'active' | 'suspended' | 'resigned' | 'abandoned' | 'standby' | 'pending' | 'rejected';
type Person = {
  id: string;
  code: string;
  name: string;
  cccdLast4: string;
  phone: string | null;
  title: string | null;
  kind: 'official' | 'probation' | 'seasonal';
  status: Status;
  division: 'guard' | 'office';
  face: 'none' | 'registered';
  hasPhoto?: boolean;
  unit: { code: string; name: string; region: string | null };
  officer: string | null;
  site: { name: string; group: string | null } | null;
};
type Unit = { code: string; name: string; region: string | null };

const STATUS_LABEL: Record<Status, { text: string; cls: string }> = {
  active: { text: 'Đang làm', cls: 'p-ok' },
  suspended: { text: 'Tạm ngưng', cls: 'p-warn' },
  resigned: { text: 'Đã nghỉ', cls: 'p-idle' },
  abandoned: { text: 'Nghỉ ngang', cls: 'p-bad' },
  standby: { text: 'Dự phòng', cls: 'p-idle' },
  pending: { text: 'Chờ duyệt', cls: 'p-warn' },
  rejected: { text: 'Không duyệt', cls: 'p-bad' },
};

/** Mã hiển thị che giữa: chỉ lộ 4 số cuối (mã NV theo CCCD, che theo quyền). */
const maskCode = (last4: string) => `••••••••${last4}`;
const siteLabel = (s: Person['site']) => (s ? [s.group, s.name].filter(Boolean).join(' · ') : null);

type Account = { id: string; username: string; status: 'active' | 'locked' };

export default function EmployeesPage() {
  const { can } = useAuth();
  const canWrite = can('people.write');
  const [tick, setTick] = useState(0);
  const [dialog, setDialog] = useState<
    | { t: 'edit'; id: string }
    | { t: 'transfer' }
    | { t: 'contracts' | 'physical' | 'terminate' | 'qr'; id: string; name: string }
    | null
  >(null);
  // Người được chọn để chuyển đơn vị; giữ qua các trang.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const pick = (ids: string[], on: boolean) =>
    setPicked((s) => {
      const next = new Set(s);
      for (const id of ids)
        if (on) next.add(id);
        else next.delete(id);
      return next;
    });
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
  const [division, setDivision] = useState<'' | 'guard' | 'office'>('');
  const [page, setPage] = useState(1);
  const [units, setUnits] = useState<Unit[]>([]);
  const [data, setData] = useState<{
    total: number;
    divisions?: { guard: number; office: number };
    items: Person[];
  }>({ total: 0, items: [] });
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
        if (division) qs.set('division', division);
        if (workUnit) qs.set('workUnit', workUnit);
        const res = await apiFetch(`/api/people?${qs}`);
        if (!res.ok)
          throw new Error(
            res.status === 403 ? 'Bạn không có quyền xem nhân sự.' : 'Không tải được danh sách.',
          );
        const json = (await res.json()) as typeof data;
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
  }, [debounced, unit, status, division, page, tick, workUnit]);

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
              <Link className="btn btn-accent" href="/quan-tri/tiep-nhan?moi=1">
                <Plus size={15} /> Tiếp nhận nhân sự mới
              </Link>
            ) : null}
            <Link className="btn" href="/quan-tri/nhap-excel">
              <Upload size={15} /> Nhập từ Excel
            </Link>
          </>
        }
      />
      <StateNote loading={false} error={error} />

      <TableCard
        title="Danh sách nhân sự"
        count={data.total}
        search={q}
        onSearch={(v) => reset(setQ)(v)}
        searchPlaceholder="Tìm tên, SĐT, 4 số CCCD…"
        toolbar={
          <>
            <Select className="input !w-60" value={unit} onChange={(e) => reset(setUnit)(e.target.value)}>
              <option value="">Tất cả chi nhánh</option>
              {units.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.region ? `${b.region} · ` : ''}
                  {b.name}
                </option>
              ))}
            </Select>
            <Select
              className="input !w-48"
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
          </>
        }
      >
        <Segmented
          className="mb-3 max-w-full"
          value={division}
          onChange={(v) => {
            reset(setDivision)(v as '' | 'guard' | 'office');
            // Bỏ chọn để không chuyển nhầm người đang bị bộ lọc che.
            setPicked(new Set());
          }}
          options={[
            {
              value: '',
              label: `Tất cả${data.divisions ? ` (${data.divisions.guard + data.divisions.office})` : ''}`,
            },
            { value: 'guard', label: `Bảo vệ${data.divisions ? ` (${data.divisions.guard})` : ''}` },
            {
              value: 'office',
              label: `Văn phòng${data.divisions ? ` (${data.divisions.office})` : ''}`,
            },
          ]}
        />

        {canWrite && picked.size > 0 ? (
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[14px]">
            <span>Đã chọn {picked.size} người</span>
            <button
              className="btn btn-accent"
              disabled={picked.size > 200}
              onClick={() => setDialog({ t: 'transfer' })}
            >
              Chuyển đơn vị, khối
            </button>
            <button className="btn" onClick={() => setPicked(new Set())}>
              Bỏ chọn
            </button>
            {picked.size > 200 ? <span className="text-muted">Tối đa 200 người một lần.</span> : null}
          </div>
        ) : null}

        {/* Bảng (màn hình rộng) */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {canWrite ? (
                  <th className="th w-9">
                    <input
                      type="checkbox"
                      aria-label="Chọn cả trang"
                      checked={view.length > 0 && view.every((e) => picked.has(e.id))}
                      onChange={(ev) =>
                        pick(
                          view.map((e) => e.id),
                          ev.target.checked,
                        )
                      }
                    />
                  </th>
                ) : null}
                {[
                  'Họ tên',
                  'Mã NV (CCCD)',
                  'SĐT',
                  'Chức danh',
                  'Chi nhánh',
                  'Mục tiêu',
                  'Loại',
                  'Khuôn mặt',
                  ...(canUsers ? ['Tài khoản'] : []),
                  'Hồ sơ HR',
                ].map((h) => (
                  <th key={h} className="th">
                    {h}
                  </th>
                ))}
                <th className="th sticky-r" style={{ right: canWrite ? 44 : 0 }}>
                  Trạng thái
                </th>
                {canWrite ? <th className="th sticky-r w-11" /> : null}
              </tr>
            </thead>
            <tbody>
              {view.map((e) => (
                <tr
                  key={e.id}
                  className={`hover:bg-brand-500/5 ${canWrite ? 'cursor-pointer' : ''}`}
                  onClick={canWrite ? () => setDialog({ t: 'edit', id: e.id }) : undefined}
                >
                  {canWrite ? (
                    <td className="td w-9" onClick={(ev) => ev.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${e.name}`}
                        checked={picked.has(e.id)}
                        onChange={(ev) => pick([e.id], ev.target.checked)}
                      />
                    </td>
                  ) : null}
                  <td className="td font-semibold">
                    {e.name}
                    {e.hasPhoto === false ? (
                      canWrite ? (
                        <button
                          className="ml-2 text-xs font-normal text-amber-700 underline"
                          onClick={() => setDialog({ t: 'edit', id: e.id })}
                          title="Mở hồ sơ để tải ảnh chân dung"
                        >
                          chưa có ảnh
                        </button>
                      ) : (
                        <span className="ml-2 text-xs font-normal text-amber-700">chưa có ảnh</span>
                      )
                    ) : null}
                  </td>
                  <td className="td text-xs">{maskCode(e.cccdLast4)}</td>
                  <td className="td text-xs">{e.phone ?? '–'}</td>
                  <td className="td">{e.title ?? '–'}</td>
                  <td className="td">
                    {e.unit.name}
                    {e.officer ? <div className="text-xs text-muted">CB: {e.officer}</div> : null}
                  </td>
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
                  {canUsers ? (
                    <td className="td whitespace-nowrap" onClick={(ev) => ev.stopPropagation()}>
                      {accountOf.get(e.id) ? (
                        <Link
                          href={`/quan-tri/tai-khoan?user=${accountOf.get(e.id)!.id}`}
                          className="text-xs underline"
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
                  <td className="td whitespace-nowrap" onClick={(ev) => ev.stopPropagation()}>
                    {canWrite ? (
                      <>
                        <button
                          className="btn !px-2 !py-1"
                          title="Xem, in, đổi mã QR"
                          aria-label={`Mã QR của ${e.name}`}
                          onClick={() => setDialog({ t: 'qr', id: e.id, name: e.name })}
                        >
                          <QrCode size={13} /> QR
                        </button>{' '}
                      </>
                    ) : null}
                    <button
                      className="btn !px-2 !py-1"
                      onClick={() => setDialog({ t: 'contracts', id: e.id, name: e.name })}
                    >
                      HĐLĐ
                    </button>{' '}
                    <button
                      className="btn !px-2 !py-1"
                      onClick={() => setDialog({ t: 'physical', id: e.id, name: e.name })}
                    >
                      Thể chất
                    </button>
                    {canWrite &&
                    (e.status === 'active' || e.status === 'standby' || e.status === 'suspended') ? (
                      <>
                        {' '}
                        <button
                          className="btn !px-2 !py-1"
                          onClick={() => setDialog({ t: 'terminate', id: e.id, name: e.name })}
                        >
                          Nghỉ việc
                        </button>
                      </>
                    ) : null}
                  </td>
                  <td className="td sticky-r" style={{ right: canWrite ? 44 : 0 }}>
                    <Pill cls={STATUS_LABEL[e.status].cls}>{STATUS_LABEL[e.status].text}</Pill>
                  </td>
                  {canWrite ? (
                    <td className="td sticky-r w-11 text-center" aria-label={`Mở hồ sơ ${e.name}`}>
                      <RightOutlined style={{ fontSize: 12, opacity: 0.45 }} />
                    </td>
                  ) : null}
                </tr>
              ))}
              {view.length === 0 && !loading ? (
                <EmptyRow colSpan={10 + (canUsers ? 1 : 0) + (canWrite ? 2 : 0)} />
              ) : null}
            </tbody>
          </table>
        </div>

        {/* Thẻ (điện thoại) */}
        <ul className="space-y-2 md:hidden">
          {view.map((e) => (
            <li key={e.id} className="rounded-lg border border-[var(--c-split)] p-3">
              <div className="flex items-start gap-2">
                {canWrite ? (
                  <input
                    type="checkbox"
                    className="mt-1"
                    aria-label={`Chọn ${e.name}`}
                    checked={picked.has(e.id)}
                    onChange={(ev) => pick([e.id], ev.target.checked)}
                  />
                ) : null}
                <div>
                  <div className="font-semibold">
                    {e.name}
                    {e.hasPhoto === false ? (
                      <span className="ml-2 text-xs font-normal text-amber-700">chưa có ảnh</span>
                    ) : null}
                  </div>
                  <div className="text-xs text-muted">{maskCode(e.cccdLast4)}</div>
                </div>
                <span className="ml-auto">
                  <Pill cls={STATUS_LABEL[e.status].cls}>{STATUS_LABEL[e.status].text}</Pill>
                </span>
              </div>
              <div className="mt-2 text-[14px] text-soft">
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
            <li className="p-6 text-center text-faint">Không có kết quả phù hợp.</li>
          ) : null}
        </ul>

        <Pager page={cur} pages={pages} onChange={setPage} />
      </TableCard>
      {dialog?.t === 'transfer' ? (
        <TransferDialog
          ids={[...picked]}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            setPicked(new Set());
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
      {dialog?.t === 'qr' ? (
        <QrCardDialog employeeId={dialog.id} name={dialog.name} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.t === 'contracts' ? (
        <LaborContractsDialog
          employeeId={dialog.id}
          name={dialog.name}
          canWrite={canWrite}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.t === 'physical' ? (
        <PhysicalDialog
          employeeId={dialog.id}
          name={dialog.name}
          canSensitive={can('people.sensitive.read')}
          onClose={() => setDialog(null)}
          onSaved={() => setDialog(null)}
        />
      ) : null}
      {dialog?.t === 'terminate' ? (
        <TerminateDialog
          employeeId={dialog.id}
          name={dialog.name}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            setTick((t) => t + 1);
          }}
        />
      ) : null}
    </>
  );
}
