'use client';

import { useState } from 'react';
import { BOOK_DOMAINS, BOOK_DOMAIN_LABEL, type BookDomain } from '@bvsv/shared';
import { useAuth } from '../../../components/auth-provider';
import { DataTable } from '../../../components/data-table';
import { PageHeader, Pill, StateNote, useActionError } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';

type HistoryRow = {
  id: string;
  action: 'lock' | 'lower' | 'clear';
  previousDate: string | null;
  lockDate: string | null;
  note: string | null;
  actor: string | null;
  at: string;
};
type LockState = {
  lockDate: string | null;
  activeUnlocks: number;
  pendingRequests: number;
  history: HistoryRow[];
};
type Req = {
  id: string;
  code: string;
  requester: string | null;
  domains: BookDomain[];
  domainLabels: string[];
  fromDate: string;
  toDate: string;
  reason: string;
  hours: number;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'revoked';
  expired: boolean;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  expiresAt: string | null;
  createdAt: string;
};

const vnDate = (ymd: string | null) => (ymd ? ymd.split('-').reverse().join('/') : '-');
const vnTime = (s: string | null) =>
  s
    ? new Date(s).toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : '-';
const ACTION: Record<HistoryRow['action'], string> = {
  lock: 'Khóa sổ',
  lower: 'Hạ mốc khóa',
  clear: 'Bỏ khóa sổ',
};

function yesterday(): string {
  const d = new Date(Date.now() - 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short' }).format(d);
}

function statusPill(r: Req) {
  if (r.status === 'pending') return <Pill cls="p-warn">Chờ duyệt</Pill>;
  if (r.status === 'approved')
    return r.expired ? <Pill cls="p-bad">Đã hết hạn</Pill> : <Pill cls="p-ok">Đang mở khóa</Pill>;
  if (r.status === 'rejected') return <Pill cls="p-bad">Từ chối</Pill>;
  if (r.status === 'revoked') return <Pill cls="p-bad">Đã thu hồi</Pill>;
  return <Pill cls="p-warn">Đã hủy</Pill>;
}

/** Khóa sổ dữ liệu: admin đặt mốc, người nhập xin mở khóa để sửa, admin duyệt có thời hạn. */
export default function BookLockPage() {
  const { can } = useAuth();
  const admin = can('books.lock');
  const state = useApi<LockState>('/api/book-lock');
  const reqs = useApi<Req[]>('/api/book-lock/requests');
  const [err, setErr] = useActionError();
  const [msg, setMsg] = useState('');

  // đặt mốc
  const [lockDate, setLockDate] = useState(yesterday());
  const [lockNote, setLockNote] = useState('');
  // xin mở khóa
  const [domains, setDomains] = useState<BookDomain[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [hours, setHours] = useState(24);
  // duyệt
  const [decisionNote, setDecisionNote] = useState('');

  const reloadAll = () => {
    state.reload();
    reqs.reload();
  };
  async function run(p: Promise<string | null>, ok: string) {
    const e = await p;
    setErr(e ?? '');
    setMsg(e ? '' : ok);
    if (!e) reloadAll();
    return e;
  }

  const cur = state.data?.lockDate ?? null;

  async function saveLock() {
    if (
      cur &&
      lockDate < cur &&
      !window.confirm(
        `Hạ mốc khóa từ ${vnDate(cur)} xuống ${vnDate(lockDate)}? Dữ liệu sau ${vnDate(lockDate)} sẽ sửa tự do lại.`,
      )
    )
      return;
    if (
      !window.confirm(
        `Khóa sổ đến hết ngày ${vnDate(lockDate)}? Dữ liệu đến ngày này sẽ không sửa được nếu không xin mở khóa.`,
      )
    )
      return;
    await run(sendJson('PUT', '/api/book-lock', { lockDate, note: lockNote || undefined }), 'Đã khóa sổ.');
  }
  async function clearLock() {
    if (!lockNote.trim()) return setErr('Bỏ khóa sổ phải ghi lý do ở ô Ghi chú.');
    if (!window.confirm('Bỏ hoàn toàn khóa sổ? Mọi dữ liệu cũ sẽ sửa tự do lại.')) return;
    await run(sendJson('DELETE', '/api/book-lock', { note: lockNote }), 'Đã bỏ khóa sổ.');
  }
  async function sendRequest() {
    const e = await run(
      sendJson('POST', '/api/book-lock/requests', {
        domains,
        fromDate: from,
        toDate: to || from,
        reason,
        hours,
      }),
      'Đã gửi yêu cầu mở khóa, chờ admin duyệt.',
    );
    if (!e) {
      setReason('');
      setDomains([]);
    }
  }
  const toggle = (d: BookDomain) => setDomains((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]));

  return (
    <>
      <PageHeader
        title="Khóa sổ dữ liệu"
        sub="Dữ liệu đến hết ngày khóa coi là đã chuẩn: chấm công, phân ca, đơn từ, hợp đồng, nghiệm thu, công nợ, lương và chi phí đều không sửa được. Muốn sửa phải xin mở khóa; admin duyệt, có lý do và thời hạn, mọi thao tác ghi vào nhật ký."
        actions={
          <button className="btn" onClick={reloadAll}>
            Làm mới
          </button>
        }
      />
      <StateNote loading={state.loading && !state.data} error={state.error}>
        <section className="glass mb-4 space-y-2 p-4 lg:p-5">
          <div className="flex flex-wrap items-center gap-2 text-[15px]">
            {cur ? (
              <>
                <Pill cls="p-bad">Đã khóa</Pill>
                <span>
                  Đã khóa sổ đến hết ngày <b>{vnDate(cur)}</b>
                </span>
              </>
            ) : (
              <>
                <Pill cls="p-warn">Chưa khóa</Pill>
                <span>Chưa đặt mốc khóa sổ: mọi dữ liệu còn sửa được.</span>
              </>
            )}
            <span className="text-muted">
              · {state.data?.activeUnlocks ?? 0} quyền mở khóa đang hiệu lực ·{' '}
              {state.data?.pendingRequests ?? 0} yêu cầu chờ duyệt
            </span>
          </div>
          {admin ? (
            <div className="grid max-w-3xl gap-3 pt-2 sm:grid-cols-[180px_1fr_auto_auto] sm:items-end">
              <label className="text-[14px] font-semibold">
                Khóa đến hết ngày
                <input
                  type="date"
                  className="input mt-1 font-normal"
                  value={lockDate}
                  max={yesterday()}
                  onChange={(e) => setLockDate(e.target.value)}
                />
              </label>
              <label className="text-[14px] font-semibold">
                Ghi chú (bắt buộc khi hạ hoặc bỏ khóa)
                <input
                  className="input mt-1 font-normal"
                  value={lockNote}
                  maxLength={500}
                  onChange={(e) => setLockNote(e.target.value)}
                />
              </label>
              <button className="btn btn-accent" disabled={!lockDate} onClick={() => void saveLock()}>
                Khóa sổ
              </button>
              {cur ? (
                <button className="btn" onClick={() => void clearLock()}>
                  Bỏ khóa
                </button>
              ) : null}
            </div>
          ) : null}
          {admin ? (
            <p className="text-[13px] text-muted">
              Chỉ khóa được đến hết ngày hôm qua. Dữ liệu theo tháng (lương, chi phí, nghiệm thu, phụ lục) bị
              khóa khi tháng đó có ngày nằm trong vùng đã khóa.
            </p>
          ) : null}
        </section>
      </StateNote>

      {err ? (
        <p role="alert" className="mb-3 text-[14px] text-red-700">
          {err}
        </p>
      ) : null}
      {msg ? <p className="mb-3 text-[14px]">{msg}</p> : null}

      {cur ? (
        <section className="glass mb-4 max-w-3xl space-y-3 p-4 lg:p-5">
          <h2 className="text-base font-semibold">Xin mở khóa để sửa dữ liệu</h2>
          <div className="space-y-1">
            {BOOK_DOMAINS.map((d) => (
              <label key={d} className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" checked={domains.includes(d)} onChange={() => toggle(d)} />
                {BOOK_DOMAIN_LABEL[d]}
              </label>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-[14px] font-semibold">
              Từ ngày
              <input
                type="date"
                className="input mt-1 font-normal"
                value={from}
                max={cur}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label className="text-[14px] font-semibold">
              Đến ngày
              <input
                type="date"
                className="input mt-1 font-normal"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
            <label className="text-[14px] font-semibold">
              Cần mở trong (giờ)
              <input
                type="number"
                min={1}
                max={168}
                className="input mt-1 font-normal"
                value={hours}
                onChange={(e) => setHours(Number(e.target.value) || 24)}
              />
            </label>
          </div>
          <label className="block text-[14px] font-semibold">
            Lý do (ít nhất 10 ký tự)
            <textarea
              className="input mt-1 font-normal"
              rows={2}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <button
            className="btn btn-accent"
            disabled={!domains.length || !from || reason.trim().length < 10}
            onClick={() => void sendRequest()}
          >
            Gửi yêu cầu
          </button>
          <p className="text-[13px] text-muted">
            Khi được duyệt, chỉ bạn sửa được, đúng nhóm dữ liệu và khoảng ngày đã xin, đến khi hết hạn.
          </p>
        </section>
      ) : null}

      <h2 className="mb-2 text-base font-semibold">{admin ? 'Yêu cầu mở khóa' : 'Yêu cầu của tôi'}</h2>
      <StateNote loading={reqs.loading && !reqs.data} error={reqs.error}>
        {admin ? (
          <label className="mb-2 block max-w-md text-[14px] font-semibold">
            Ghi chú khi duyệt hoặc từ chối (từ chối bắt buộc)
            <input
              className="input mt-1 font-normal"
              value={decisionNote}
              maxLength={500}
              onChange={(e) => setDecisionNote(e.target.value)}
            />
          </label>
        ) : null}
        <DataTable
          rows={reqs.data ?? []}
          rowKey={(r) => r.id}
          empty="Chưa có yêu cầu mở khóa nào."
          columns={[
            { key: 'code', header: 'Mã', cell: (r) => r.code, className: 'whitespace-nowrap' },
            { key: 'who', header: 'Người xin', cell: (r) => r.requester ?? '-' },
            { key: 'dom', header: 'Nhóm dữ liệu', cell: (r) => r.domainLabels.join('; ') },
            {
              key: 'range',
              header: 'Khoảng ngày',
              cell: (r) => `${vnDate(r.fromDate)} - ${vnDate(r.toDate)}`,
              className: 'whitespace-nowrap',
            },
            { key: 'why', header: 'Lý do', cell: (r) => r.reason },
            { key: 'st', header: 'Trạng thái', cell: (r) => statusPill(r) },
            {
              key: 'exp',
              header: 'Hạn mở',
              cell: (r) => (r.status === 'approved' ? vnTime(r.expiresAt) : `${r.hours} giờ (đề xuất)`),
              className: 'whitespace-nowrap',
            },
            {
              key: 'dec',
              header: 'Duyệt bởi',
              cell: (r) =>
                r.decidedBy ? `${r.decidedBy}${r.decisionNote ? `: ${r.decisionNote}` : ''}` : '-',
            },
            {
              key: 'act',
              header: '',
              cell: (r) => (
                <span className="flex flex-wrap gap-1">
                  {admin && r.status === 'pending' ? (
                    <>
                      <button
                        className="btn btn-accent !px-2 !py-1"
                        onClick={() =>
                          void run(
                            sendJson('POST', `/api/book-lock/requests/${r.id}/decide`, {
                              approve: true,
                              note: decisionNote || undefined,
                            }),
                            `Đã duyệt ${r.code}.`,
                          )
                        }
                      >
                        Duyệt
                      </button>
                      <button
                        className="btn !px-2 !py-1"
                        onClick={() =>
                          void run(
                            sendJson('POST', `/api/book-lock/requests/${r.id}/decide`, {
                              approve: false,
                              note: decisionNote,
                            }),
                            `Đã từ chối ${r.code}.`,
                          )
                        }
                      >
                        Từ chối
                      </button>
                    </>
                  ) : null}
                  {admin && r.status === 'approved' && !r.expired ? (
                    <button
                      className="btn !px-2 !py-1"
                      onClick={() =>
                        void run(
                          sendJson('POST', `/api/book-lock/requests/${r.id}/revoke`),
                          `Đã thu hồi ${r.code}.`,
                        )
                      }
                    >
                      Thu hồi
                    </button>
                  ) : null}
                  {r.status === 'pending' && !admin ? (
                    <button
                      className="btn !px-2 !py-1"
                      onClick={() =>
                        void run(
                          sendJson('POST', `/api/book-lock/requests/${r.id}/cancel`),
                          `Đã hủy ${r.code}.`,
                        )
                      }
                    >
                      Hủy
                    </button>
                  ) : null}
                </span>
              ),
            },
          ]}
        />
      </StateNote>

      <h2 className="mb-2 mt-6 text-base font-semibold">Lịch sử khóa sổ</h2>
      <DataTable
        rows={state.data?.history ?? []}
        rowKey={(h) => h.id}
        empty="Chưa khóa sổ lần nào."
        columns={[
          { key: 'at', header: 'Thời điểm', cell: (h) => vnTime(h.at), className: 'whitespace-nowrap' },
          { key: 'a', header: 'Thao tác', cell: (h) => ACTION[h.action] },
          {
            key: 'd',
            header: 'Mốc khóa',
            cell: (h) => `${vnDate(h.previousDate)} → ${h.lockDate ? vnDate(h.lockDate) : 'không khóa'}`,
            className: 'whitespace-nowrap',
          },
          { key: 'who', header: 'Người thực hiện', cell: (h) => h.actor ?? '-' },
          { key: 'n', header: 'Ghi chú', cell: (h) => h.note ?? '' },
        ]}
      />
    </>
  );
}
