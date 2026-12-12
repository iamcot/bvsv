'use client';

import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { PageHeader, Pill, StateNote } from '../../../components/ui';
import { postJson, useApi } from '../../../lib/use-api';

type TestSite = {
  id: string;
  code: string;
  name: string;
  total: number;
  items: { key: string; label: string; rows: number }[];
};
type Found = { id: string; code: string; name: string; isTest?: boolean };

/** Mục tiêu thử: dữ liệu phát sinh tại đây là dữ liệu thử, báo cáo và bảng lương bỏ qua, xóa được một nút. */
export default function TestSitesPage() {
  return (
    <>
      <SitesBlock />
      <EmployeesBlock />
    </>
  );
}

type TestEmp = { id: string; code: string; name: string; total: number; items: TestSite['items'] };
type FoundEmp = { id: string; fullName: string; code: string };

/** Nhân viên thử: tài khoản/nhân sự tạo riêng để thử. Xóa dữ liệu của người này, hồ sơ giữ nguyên. */
function EmployeesBlock() {
  const { can } = useAuth();
  const allowed = can('backup.manage');
  const list = useApi<TestEmp[]>(allowed ? '/api/admin/test-employees' : null);
  const [q, setQ] = useState('');
  const search = useApi<{ items: FoundEmp[] }>(
    allowed && q.trim().length >= 2 ? `/api/employees?pageSize=8&q=${encodeURIComponent(q.trim())}` : null,
  );
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Record<string, string>>({});
  if (!allowed) return null;

  async function act(path: string, body: unknown, done: string) {
    setBusy(true);
    setMsg('');
    const r = await postJson<unknown>(path, body);
    setBusy(false);
    setMsg(r.error ?? done);
    if (!r.error) list.reload();
  }
  const ids = new Set((list.data ?? []).map((e) => e.id));
  return (
    <>
      <h2 className="mb-1 mt-8 text-[17px] font-semibold">Nhân viên thử</h2>
      <p className="mb-3 text-[14px] text-muted">
        Dùng cho người tham gia thử nghiệm (nhân sự tạo riêng để thử, không phải nhân viên thật): xóa được
        chấm công, ca, đơn, điều động, cảnh báo, thông báo của riêng người đó, và bảng lương bỏ qua họ. Hồ sơ
        nhân viên và tài khoản giữ nguyên. Không bật cho nhân viên thật.
      </p>
      {msg ? <p className="mb-3 text-[14px]">{msg}</p> : null}
      <section className="glass mb-4 space-y-3 p-4 lg:p-5 text-[14px]">
        <input
          className="input w-full max-w-md"
          placeholder="Gõ tên nhân viên (từ 2 ký tự)"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {(search.data?.items ?? []).map((e) => (
          <div key={e.id} className="flex items-center gap-3">
            <span>
              {e.fullName} <span className="text-muted">({e.code})</span>
            </span>
            {ids.has(e.id) ? (
              <Pill cls="p-warn">Đang thử</Pill>
            ) : (
              <button
                className="btn !px-2 !py-1"
                disabled={busy}
                onClick={() =>
                  void act(
                    `/api/admin/test-employees/${e.id}/enable`,
                    {},
                    `Đã đánh dấu ${e.fullName} là nhân viên thử.`,
                  )
                }
              >
                Đánh dấu nhân viên thử
              </button>
            )}
          </div>
        ))}
      </section>
      {(list.data ?? []).map((e) => (
        <section key={e.id} className="glass mb-4 space-y-3 p-4 lg:p-5 text-[14px]">
          <div className="flex flex-wrap items-center gap-2">
            <b>{e.name}</b>
            <span className="text-muted">({e.code})</span>
            <Pill cls="p-warn">Đang thử</Pill>
            <span className="text-muted">{e.total} dòng dữ liệu thử</span>
          </div>
          {e.total > 0 ? (
            <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
              {e.items
                .filter((i) => i.rows > 0)
                .map((i) => (
                  <li key={i.key} className="flex justify-between gap-3">
                    <span>{i.label}</span>
                    <b>{i.rows}</b>
                  </li>
                ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {e.total > 0 ? (
              <>
                <input
                  className="input"
                  placeholder="Gõ XOA để xác nhận"
                  value={confirm[e.id] ?? ''}
                  onChange={(ev) => setConfirm({ ...confirm, [e.id]: ev.target.value })}
                />
                <button
                  className="btn btn-accent"
                  disabled={busy || (confirm[e.id] ?? '').trim().toUpperCase() !== 'XOA'}
                  onClick={() =>
                    void act(
                      `/api/admin/test-employees/${e.id}/purge`,
                      { confirm: confirm[e.id] ?? '' },
                      'Đã sao lưu và xóa dữ liệu thử của nhân viên.',
                    )
                  }
                >
                  Xóa dữ liệu thử
                </button>
              </>
            ) : (
              <button
                className="btn"
                disabled={busy}
                onClick={() =>
                  void act(
                    `/api/admin/test-employees/${e.id}/disable`,
                    {},
                    'Đã tắt chế độ thử cho nhân viên.',
                  )
                }
              >
                Tắt chế độ thử
              </button>
            )}
          </div>
        </section>
      ))}
    </>
  );
}

function SitesBlock() {
  const { can } = useAuth();
  const allowed = can('backup.manage');
  const list = useApi<TestSite[]>(allowed ? '/api/admin/test-sites' : null);
  const [q, setQ] = useState('');
  const search = useApi<{ items: Found[] }>(
    allowed && q.trim().length >= 2 ? `/api/sites?pageSize=8&q=${encodeURIComponent(q.trim())}` : null,
  );
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Record<string, string>>({});

  if (!allowed)
    return (
      <>
        <PageHeader title="Mục tiêu thử" />
        <p className="text-sm text-muted">Chỉ quản trị hệ thống dùng được mục này.</p>
      </>
    );

  async function act(path: string, body: unknown, done: string) {
    setBusy(true);
    setMsg('');
    const r = await postJson<unknown>(path, body);
    setBusy(false);
    setMsg(r.error ?? done);
    if (!r.error) list.reload();
  }

  const testIds = new Set((list.data ?? []).map((s) => s.id));
  return (
    <>
      <PageHeader
        title="Mục tiêu thử"
        sub="Bật chế độ thử cho một mục tiêu: mọi dữ liệu phát sinh tại đó (kể cả do nhân viên thật chấm công, xếp ca, điều động, làm đơn) đều là dữ liệu thử. Báo cáo, KPI, doanh thu và bảng lương tự bỏ qua mục tiêu thử. Bấm một nút để xóa sạch dữ liệu thử; xóa xong mới tắt được chế độ thử."
      />
      {msg ? <p className="mb-3 text-[14px]">{msg}</p> : null}
      <section className="glass mb-4 space-y-3 p-4 lg:p-5 text-[14px]">
        <h2 className="text-[15px] font-semibold">Chọn mục tiêu để thử</h2>
        <input
          className="input w-full max-w-md"
          placeholder="Gõ tên hoặc mã mục tiêu (từ 2 ký tự)"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {(search.data?.items ?? []).map((s) => (
          <div key={s.id} className="flex items-center gap-3">
            <span>
              {s.name} <span className="text-muted">({s.code})</span>
            </span>
            {testIds.has(s.id) ? (
              <Pill cls="p-warn">Đang thử</Pill>
            ) : (
              <button
                className="btn !px-2 !py-1"
                disabled={busy}
                onClick={() =>
                  void act(`/api/admin/test-sites/${s.id}/enable`, {}, `Đã bật chế độ thử cho ${s.name}.`)
                }
              >
                Bật chế độ thử
              </button>
            )}
          </div>
        ))}
      </section>
      <StateNote loading={list.loading && !list.data} error={list.error}>
        {(list.data ?? []).length === 0 ? (
          <p className="text-muted">Chưa có mục tiêu nào ở chế độ thử.</p>
        ) : null}
        {(list.data ?? []).map((s) => (
          <section key={s.id} className="glass mb-4 space-y-3 p-4 lg:p-5 text-[14px]">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-semibold">
                {s.name} <span className="font-normal text-muted">({s.code})</span>
              </h2>
              <Pill cls="p-warn">Đang thử</Pill>
              <span className="text-muted">{s.total} dòng dữ liệu thử</span>
            </div>
            {s.total > 0 ? (
              <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
                {s.items
                  .filter((i) => i.rows > 0)
                  .map((i) => (
                    <li key={i.key} className="flex justify-between gap-3">
                      <span>{i.label}</span>
                      <b>{i.rows}</b>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="text-muted">Không còn dữ liệu thử. Có thể tắt chế độ thử.</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {s.total > 0 ? (
                <>
                  <input
                    className="input"
                    placeholder={`Gõ ${s.code} để xác nhận`}
                    value={confirm[s.id] ?? ''}
                    onChange={(e) => setConfirm({ ...confirm, [s.id]: e.target.value })}
                  />
                  <button
                    className="btn btn-accent"
                    disabled={busy || (confirm[s.id] ?? '').trim().toUpperCase() !== s.code.toUpperCase()}
                    onClick={() =>
                      void act(
                        `/api/admin/test-sites/${s.id}/purge`,
                        { confirm: confirm[s.id] ?? '' },
                        'Đã sao lưu và xóa sạch dữ liệu thử của mục tiêu.',
                      )
                    }
                  >
                    Xóa dữ liệu thử
                  </button>
                </>
              ) : (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() =>
                    void act(
                      `/api/admin/test-sites/${s.id}/disable`,
                      {},
                      'Đã tắt chế độ thử, mục tiêu trở lại bình thường.',
                    )
                  }
                >
                  Tắt chế độ thử
                </button>
              )}
            </div>
          </section>
        ))}
      </StateNote>
    </>
  );
}
