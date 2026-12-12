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
