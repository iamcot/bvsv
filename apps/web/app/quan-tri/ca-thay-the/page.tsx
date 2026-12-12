'use client';

import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { Seg } from '../../../components/antd-inputs';
import { DataTable } from '../../../components/data-table';
import { PageHeader, Pill, StateNote, useActionError } from '../../../components/ui';
import { useWorkUnit } from '../../../components/work-unit';
import { postJson, sendJson, useApi } from '../../../lib/use-api';

type Page<T> = { items: T[]; total: number };
type Status = 'open' | 'proposed' | 'confirmed' | 'covered' | 'unfilled' | 'cancelled';
type Rep = {
  id: string;
  site: { id: string; name: string };
  workDate: string;
  shift: { name: string; startTime: string; endTime: string } | null;
  absent: { id: string; fullName: string | null };
  replacement: { id: string; fullName: string | null } | null;
  reasonLabel: string;
  status: Status;
  dispatchStatus: 'draft' | 'active' | 'cancelled' | null;
  deadlineAt: string;
  overdue: boolean;
  note: string | null;
};
type Cand = {
  id: string;
  fullName: string;
  orgUnit: { name: string };
  sites: { name: string }[];
  distanceKm: number | null;
  standardOk: boolean;
  standardUnmet: { label: string; detail: string }[];
  enforcement: 'warn' | 'block' | null;
};

const ST: Record<Status, readonly [string, string]> = {
  open: ['Cần thay', 'p-bad'],
  proposed: ['Chờ xác nhận', 'p-warn'],
  confirmed: ['Đã có người, chờ chấm vào', 'p-info'],
  covered: ['Đã chấm đủ', 'p-ok'],
  unfilled: ['Không thay được', 'p-idle'],
  cancelled: ['Đã hủy', 'p-idle'],
};
const VIEWS = [
  ['active', 'Đang cần thay'],
  ['covered', 'Đã chấm đủ'],
  ['unfilled', 'Không thay được'],
  ['cancelled', 'Đã hủy'],
] as const;
const fmt = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
const dmy = (s: string) => s.split('-').reverse().join('/');

/** Quản lý ca thay thế (D11): ca đã xếp mà người được xếp vắng; chọn người thay, theo dõi tới khi chấm vào. */
export default function ReplacementsPage() {
  const { can } = useAuth();
  const { scoped } = useWorkUnit();
  const [view, setView] = useState<(typeof VIEWS)[number][0]>('active');
  const list = useApi<Page<Rep>>(scoped(`/api/replacements?pageSize=100&status=${view}`));
  const [err, setErr] = useActionError();
  const [pick, setPick] = useState<Rep | null>(null);
  const cands = useApi<{ items: Cand[] }>(pick ? `/api/replacements/${pick.id}/candidates?limit=40` : null);
  const [exception, setException] = useState('');
  const [needException, setNeedException] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canWrite = can('dispatch.write');

  async function assign(c: Cand) {
    if (!pick) return;
    const blocked = !c.standardOk && c.enforcement === 'block';
    if (blocked && needException !== c.id) {
      setNeedException(c.id);
      return;
    }
    setBusy(true);
    const { error } = await postJson(`/api/replacements/${pick.id}/assign`, {
      employeeId: c.id,
      ...(blocked ? { exceptionApproved: true, exceptionReason: exception.trim() } : {}),
    });
    setBusy(false);
    setErr(error ?? '');
    if (!error) {
      setPick(null);
      setNeedException(null);
      setException('');
      list.reload();
    }
  }
  async function act(path: string, body?: unknown) {
    const error = await sendJson('POST', path, body ?? {});
    setErr(error ?? '');
    list.reload();
  }
  async function unfilled(r: Rep) {
    const reason = (document.getElementById(`why-${r.id}`) as HTMLInputElement | null)?.value ?? '';
    await act(`/api/replacements/${r.id}/close`, { status: 'unfilled', note: reason });
  }

  return (
    <>
      <PageHeader
        title="Quản lý ca thay thế"
        sub="Ca đã xếp nhưng người được xếp vắng (nghỉ phép được duyệt, ốm, bỏ ca). Chọn người thay, theo dõi tới khi người thay chấm vào. Hạn có người: 2 giờ trước giờ vào ca."
        scoped
        actions={<Seg value={view} onChange={setView} options={VIEWS} />}
      />
      <StateNote loading={list.loading && !list.data} error={list.error || err}>
        <DataTable
          rows={list.data?.items ?? []}
          rowKey={(r) => r.id}
          empty="Không có ca nào cần thay."
          columns={[
            {
              key: 'deadline',
              header: 'Hạn có người',
              cell: (r) => (
                <span className={r.overdue ? 'font-semibold text-red-700' : ''}>
                  {fmt(r.deadlineAt)}
                  {r.overdue ? ' · quá hạn' : ''}
                </span>
              ),
              sort: (r) => r.deadlineAt,
              className: 'whitespace-nowrap text-xs',
            },
            { key: 'site', header: 'Mục tiêu', cell: (r) => r.site.name, sort: (r) => r.site.name },
            {
              key: 'shift',
              header: 'Ca',
              cell: (r) =>
                `${dmy(r.workDate)} · ${r.shift ? `${r.shift.name} ${r.shift.startTime}-${r.shift.endTime}` : ''}`,
              sort: (r) => r.workDate,
              className: 'whitespace-nowrap',
            },
            {
              key: 'absent',
              header: 'Người vắng',
              cell: (r) => (
                <>
                  <b>{r.absent.fullName}</b>
                  <div className="text-xs text-muted">{r.reasonLabel}</div>
                </>
              ),
            },
            {
              key: 'repl',
              header: 'Người thay',
              cell: (r) => r.replacement?.fullName ?? '–',
              className: 'whitespace-nowrap',
            },
            {
              key: 'status',
              header: 'Trạng thái',
              cell: (r) => <Pill cls={ST[r.status][1]}>{ST[r.status][0]}</Pill>,
            },
            {
              key: 'act',
              header: '',
              cell: (r) =>
                canWrite && (r.status === 'open' || r.status === 'proposed' || r.status === 'confirmed') ? (
                  <span className="flex flex-wrap items-center gap-1">
                    {r.status !== 'confirmed' ? (
                      <button className="btn btn-accent !px-2 !py-1" onClick={() => setPick(r)}>
                        {r.status === 'open' ? 'Chọn người thay' : 'Đổi người'}
                      </button>
                    ) : null}
                    {r.status === 'proposed' ? (
                      <button
                        className="btn !px-2 !py-1"
                        onClick={() => void act(`/api/replacements/${r.id}/confirm`)}
                      >
                        Xác nhận
                      </button>
                    ) : null}
                    <input
                      id={`why-${r.id}`}
                      className="input !w-40 !py-1"
                      placeholder="Lý do nếu không thay được"
                    />
                    <button className="btn !px-2 !py-1" onClick={() => void unfilled(r)}>
                      Không thay được
                    </button>
                    <button
                      className="btn !px-2 !py-1"
                      onClick={() => void act(`/api/replacements/${r.id}/close`, { status: 'cancelled' })}
                    >
                      Hủy
                    </button>
                  </span>
                ) : (
                  (r.note ?? '')
                ),
            },
          ]}
        />
      </StateNote>

      {pick ? (
        <section className="card mt-4 p-4">
          <div className="mb-2 flex items-center gap-2">
            <h3 className="m-0 text-[15px] font-semibold">
              Chọn người thay cho {pick.absent.fullName} · {pick.site.name} · {dmy(pick.workDate)}
            </h3>
            <button className="btn ml-auto !px-2 !py-1" onClick={() => setPick(null)}>
              Đóng
            </button>
          </div>
          <p className="mb-2 text-xs text-muted">
            Gợi ý người đang rảnh, gần mục tiêu, cùng chi nhánh trước. Người thuộc đơn vị khác: lệnh điều động chờ
            bên quản lý người đó xác nhận.
          </p>
          <StateNote loading={cands.loading && !cands.data} error={cands.error}>
            <DataTable
              rows={cands.data?.items ?? []}
              rowKey={(c) => c.id}
              empty="Không có người rảnh phù hợp."
              columns={[
                { key: 'n', header: 'Nhân sự', cell: (c) => c.fullName, className: 'font-semibold' },
                { key: 'u', header: 'Đơn vị', cell: (c) => c.orgUnit.name },
                { key: 's', header: 'Đang ở', cell: (c) => c.sites.map((s) => s.name).join(', ') || '–' },
                {
                  key: 'd',
                  header: 'Cách mục tiêu',
                  cell: (c) => (c.distanceKm === null ? '–' : `${c.distanceKm} km`),
                  sort: (c) => c.distanceKm ?? 9999,
                },
                {
                  key: 'std',
                  header: 'Tiêu chuẩn',
                  cell: (c) =>
                    c.standardOk ? (
                      <Pill cls="p-ok">Đạt</Pill>
                    ) : (
                      <span title={c.standardUnmet.map((u) => `${u.label}: ${u.detail}`).join('\n')}>
                        <Pill cls="p-warn">Chưa đạt ({c.standardUnmet.length})</Pill>
                      </span>
                    ),
                },
                {
                  key: 'a',
                  header: '',
                  cell: (c) => (
                    <span className="flex items-center gap-1">
                      {needException === c.id ? (
                        <input
                          className="input !w-56 !py-1"
                          placeholder="Lý do duyệt ngoại lệ (≥ 5 ký tự)"
                          value={exception}
                          onChange={(e) => setException(e.target.value)}
                        />
                      ) : null}
                      <button
                        className="btn btn-accent !px-2 !py-1"
                        disabled={busy || (needException === c.id && exception.trim().length < 5)}
                        onClick={() => void assign(c)}
                      >
                        {needException === c.id ? 'Duyệt ngoại lệ và chọn' : 'Chọn'}
                      </button>
                    </span>
                  ),
                },
              ]}
            />
          </StateNote>
        </section>
      ) : null}
    </>
  );
}
