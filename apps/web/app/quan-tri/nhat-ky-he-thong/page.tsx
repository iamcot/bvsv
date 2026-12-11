'use client';

import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { DataTable } from '../../../components/data-table';
import { PageHeader, StateNote } from '../../../components/ui';
import { apiFetch } from '../../../lib/auth';
import { readError, useApi } from '../../../lib/use-api';

type Actor = { username: string; fullName: string } | null;
type Change = {
  id: string;
  at: string;
  actor: Actor;
  action: string;
  entity: string;
  entityId: string;
  before: unknown;
  after: unknown;
  ip: string | null;
};
type Access = {
  id: string;
  at: string;
  user: { username: string; fullName: string };
  entity: string;
  entityId: string;
  field: string;
};
type Page<T> = { items: T[]; total: number; page: number; pageSize: number };

const PAGE_SIZE = 50;
const fmt = (s: string) =>
  new Date(s).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'medium',
  });
/** Ngày VN (YYYY-MM-DD) -> mốc ISO 00:00 giờ VN. */
const dayIso = (d: string, addDays = 0) =>
  new Date(new Date(`${d}T00:00:00+07:00`).getTime() + addDays * 86400_000).toISOString();

function Json({ v }: { v: unknown }) {
  return v == null ? null : (
    <pre className="max-h-40 max-w-md overflow-auto text-[11px] whitespace-pre-wrap">
      {JSON.stringify(v, null, 1)}
    </pre>
  );
}

export default function SystemLogPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState<'changes' | 'access'>('changes');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [verify, setVerify] = useState('');

  const qs = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (from) qs.set('from', dayIso(from));
  if (to) qs.set('to', dayIso(to, 1));
  if (tab === 'changes' && action.trim()) qs.set('action', action.trim());
  const path = can('audit.read') ? `/api/${tab === 'changes' ? 'audit-logs' : 'access-logs'}?${qs}` : null;
  const changes = useApi<Page<Change>>(tab === 'changes' ? path : null);
  const access = useApi<Page<Access>>(tab === 'access' ? path : null);
  const cur = tab === 'changes' ? changes : access;
  const total = cur.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  async function check() {
    setVerify('Đang kiểm tra...');
    try {
      const res = await apiFetch('/api/audit-logs/verify', { method: 'POST' });
      if (!res.ok) return setVerify(await readError(res));
      const r = (await res.json()) as { ok: boolean; brokenAtId: string | null };
      setVerify(
        r.ok
          ? 'Chuỗi nhật ký nguyên vẹn.'
          : `Phát hiện chuỗi nhật ký bị sửa hoặc đứt tại bản ghi #${r.brokenAtId}.`,
      );
    } catch {
      setVerify('Không kết nối được máy chủ.');
    }
  }

  if (!can('audit.read'))
    return (
      <>
        <PageHeader title="Nhật ký hệ thống" />
        <p className="text-sm text-muted">Chỉ quản trị hệ thống xem được nhật ký này.</p>
      </>
    );

  const reset = (t: 'changes' | 'access') => {
    setTab(t);
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Nhật ký hệ thống"
        sub="Ai đã đổi dữ liệu gì, ai đã xem dữ liệu nhạy cảm (CCCD, ảnh). Chỉ đọc, không sửa được."
        actions={
          tab === 'changes' ? (
            <button className="btn" onClick={() => void check()}>
              Kiểm tra toàn vẹn
            </button>
          ) : undefined
        }
      />
      {verify ? <p className="mb-2 text-xs text-muted">{verify}</p> : null}
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <button className={`btn ${tab === 'changes' ? 'btn-accent' : ''}`} onClick={() => reset('changes')}>
          Thay đổi dữ liệu
        </button>
        <button className={`btn ${tab === 'access' ? 'btn-accent' : ''}`} onClick={() => reset('access')}>
          Xem dữ liệu nhạy cảm
        </button>
        <label className="text-xs">
          Từ ngày
          <input
            type="date"
            className="input mt-1 w-auto"
            value={from}
            onChange={(e) => (setFrom(e.target.value), setPage(1))}
          />
        </label>
        <label className="text-xs">
          Đến ngày
          <input
            type="date"
            className="input mt-1 w-auto"
            value={to}
            onChange={(e) => (setTo(e.target.value), setPage(1))}
          />
        </label>
        {tab === 'changes' ? (
          <label className="text-xs">
            Hành động bắt đầu bằng
            <input
              className="input mt-1 w-40"
              placeholder="vd. rules."
              value={action}
              onChange={(e) => (setAction(e.target.value), setPage(1))}
            />
          </label>
        ) : null}
      </div>
      <StateNote loading={cur.loading && !cur.data} error={cur.error}>
        {tab === 'changes' ? (
          <DataTable
            rows={changes.data?.items ?? []}
            rowKey={(x) => x.id}
            pageSize={PAGE_SIZE}
            empty="Không có bản ghi."
            columns={[
              {
                key: 'at',
                header: 'Thời gian',
                cell: (x) => fmt(x.at),
                className: 'whitespace-nowrap text-xs',
              },
              { key: 'actor', header: 'Người làm', cell: (x) => x.actor?.fullName ?? 'Hệ thống' },
              { key: 'action', header: 'Hành động', cell: (x) => x.action, className: 'font-mono text-xs' },
              {
                key: 'entity',
                header: 'Đối tượng',
                cell: (x) => `${x.entity} ${x.entityId}`,
                className: 'text-xs',
              },
              { key: 'before', header: 'Trước', cell: (x) => <Json v={x.before} /> },
              { key: 'after', header: 'Sau', cell: (x) => <Json v={x.after} /> },
              { key: 'ip', header: 'IP', cell: (x) => x.ip ?? '', className: 'font-mono text-xs' },
            ]}
          />
        ) : (
          <DataTable
            rows={access.data?.items ?? []}
            rowKey={(x) => x.id}
            pageSize={PAGE_SIZE}
            empty="Không có bản ghi."
            columns={[
              {
                key: 'at',
                header: 'Thời gian',
                cell: (x) => fmt(x.at),
                className: 'whitespace-nowrap text-xs',
              },
              { key: 'user', header: 'Người xem', cell: (x) => x.user.fullName },
              {
                key: 'entity',
                header: 'Đối tượng',
                cell: (x) => `${x.entity} ${x.entityId}`,
                className: 'text-xs',
              },
              { key: 'field', header: 'Trường', cell: (x) => x.field, className: 'font-mono text-xs' },
            ]}
          />
        )}
        <div className="mt-2 flex items-center gap-2 text-xs">
          <button className="btn !px-2 !py-1" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Trang trước
          </button>
          <span>
            Trang {page}/{pages} · {total} bản ghi
          </span>
          <button className="btn !px-2 !py-1" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Trang sau
          </button>
        </div>
      </StateNote>
    </>
  );
}
