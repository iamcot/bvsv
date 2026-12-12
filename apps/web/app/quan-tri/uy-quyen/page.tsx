'use client';

import { useSearchParams } from 'next/navigation';
import { useBadgeTab, withCount } from '../../../components/badges';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { DataTable } from '../../../components/data-table';
import { PageHeader, Pill, StateNote } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';

type Person = { id: string; username: string; fullName: string };
type Item = {
  id: string;
  from: Person;
  to: Person;
  fromAt: string;
  toAt: string;
  reason: string | null;
  status: 'upcoming' | 'active' | 'ended';
};
type Page = { items: Item[]; total: number };

const STATUS = {
  upcoming: ['Chờ hiệu lực', 'p-idle'],
  active: ['Đang hiệu lực', 'p-ok'],
  ended: ['Đã hết', 'p-bad'],
} as const;
const fmt = (s: string) =>
  new Date(s).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'short',
  });
/** `datetime-local` (giờ VN) -> ISO. */
const vnToIso = (v: string) => new Date(`${v}:00+07:00`).toISOString();
const nowVn = (addDays = 0) =>
  new Date(Date.now() + 7 * 3600_000 + addDays * 86400_000).toISOString().slice(0, 16);

export default function DelegationsPage() {
  const { can, me } = useAuth();
  const qFilter = useSearchParams().get('filter');
  const [status, setStatus] = useState(qFilter === 'ending' ? 'ending' : '');
  useEffect(() => {
    if (qFilter === 'ending') setStatus('ending');
  }, [qFilter]);
  const nEnding = useBadgeTab('ending');
  const list = useApi<Page>(
    can('delegations.write')
      ? `/api/delegations?pageSize=100${status && status !== 'ending' ? `&status=${status}` : status === 'ending' ? '&status=active' : ''}`
      : null,
  );
  const [to, setTo] = useState('');
  const [fromAt, setFromAt] = useState('');
  const [toAt, setToAt] = useState(() => nowVn(7).slice(0, 10) + 'T23:59');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');

  async function create() {
    const e = await sendJson('POST', '/api/delegations', {
      toUsername: to.trim(),
      ...(fromAt ? { fromAt: vnToIso(fromAt) } : {}),
      toAt: vnToIso(toAt),
      reason: reason.trim() || undefined,
    });
    setErr(e ?? '');
    if (!e) {
      setTo('');
      setReason('');
      list.reload();
    }
  }
  async function revoke(id: string) {
    const e = await sendJson('DELETE', `/api/delegations/${id}`);
    setErr(e ?? '');
    if (!e) list.reload();
  }

  if (!can('delegations.write'))
    return (
      <>
        <PageHeader title="Ủy quyền tạm thời" />
        <p className="text-sm text-muted">Bạn không có quyền ủy quyền.</p>
      </>
    );

  return (
    <>
      <PageHeader
        title="Ủy quyền tạm thời"
        sub="Người nhận xem và xử lý được dữ liệu thuộc phạm vi của bạn trong thời gian ủy quyền (tối đa 90 ngày). Họ không nhận thêm quyền thao tác: cần có sẵn vai trò phù hợp. Thu hồi có hiệu lực ngay."
      />
      <section className="glass mb-4 max-w-2xl space-y-3 p-4 lg:p-5">
        <h2 className="text-base font-semibold">Tạo ủy quyền</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-[14px] font-semibold">
            Tên đăng nhập người nhận
            <input className="input mt-1 font-normal" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label className="text-[14px] font-semibold">
            Lý do (không bắt buộc)
            <input
              className="input mt-1 font-normal"
              value={reason}
              maxLength={255}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <label className="text-[14px] font-semibold">
            Từ lúc (để trống = ngay bây giờ)
            <input
              type="datetime-local"
              className="input mt-1 font-normal"
              value={fromAt}
              onChange={(e) => setFromAt(e.target.value)}
            />
          </label>
          <label className="text-[14px] font-semibold">
            Đến lúc
            <input
              type="datetime-local"
              className="input mt-1 font-normal"
              value={toAt}
              onChange={(e) => setToAt(e.target.value)}
            />
          </label>
        </div>
        <button className="btn btn-accent" disabled={!to.trim() || !toAt} onClick={() => void create()}>
          Ủy quyền
        </button>
        {err ? (
          <p role="alert" className="text-[14px] text-red-700">
            {err}
          </p>
        ) : null}
      </section>

      <div className="mb-2 flex items-center gap-2">
        <Select
          className="input w-auto"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Trạng thái"
        >
          <option value="">Tất cả</option>
          <option value="active">Đang hiệu lực</option>
          <option value="ending">{withCount('Sắp hết hạn (7 ngày)', nEnding)}</option>
          <option value="upcoming">Chờ hiệu lực</option>
          <option value="ended">Đã hết</option>
        </Select>
      </div>
      <StateNote loading={list.loading && !list.data} error={list.error}>
        <DataTable
          rows={(list.data?.items ?? []).filter(
            (x) => status !== 'ending' || Date.parse(x.toAt) <= Date.now() + 7 * 86_400_000,
          )}
          rowKey={(x) => x.id}
          empty="Chưa có ủy quyền nào."
          columns={[
            {
              key: 'from',
              header: 'Người ủy quyền',
              cell: (x) => x.from.fullName,
              sort: (x) => x.from.fullName,
            },
            { key: 'to', header: 'Người nhận', cell: (x) => x.to.fullName, sort: (x) => x.to.fullName },
            {
              key: 'at',
              header: 'Thời gian (giờ VN)',
              cell: (x) => `${fmt(x.fromAt)} → ${fmt(x.toAt)}`,
              sort: (x) => x.fromAt,
              className: 'whitespace-nowrap text-xs',
            },
            { key: 'reason', header: 'Lý do', cell: (x) => x.reason ?? '', className: 'text-soft' },
            {
              key: 'status',
              header: 'Trạng thái',
              cell: (x) => <Pill cls={STATUS[x.status][1]}>{STATUS[x.status][0]}</Pill>,
            },
            {
              key: 'act',
              header: '',
              cell: (x) =>
                x.status !== 'ended' && (x.from.id === me.user.id || can('*')) ? (
                  <button className="btn !px-2 !py-1" onClick={() => void revoke(x.id)}>
                    Thu hồi
                  </button>
                ) : null,
            },
          ]}
        />
      </StateNote>
    </>
  );
}
