'use client';

import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { PageHeader, Pill, StateNote } from '../../../components/ui';
import { postJson, useApi } from '../../../lib/use-api';

type Item = { key: string; label: string; rows: number };
type TestSite = { id: string; code: string; name: string; total: number; items: Item[] };
type TestEmp = { id: string; code: string; name: string; total: number; items: Item[] };
type FoundSite = { id: string; code: string; name: string };
type FoundEmp = { id: string; fullName: string; code: string };

/**
 * Mục tiêu thử và nhân viên thử: dữ liệu thử của chúng xóa bằng MỘT nút duy nhất ở đầu trang.
 * Mục tiêu thử: mọi dữ liệu phát sinh tại đó (kể cả do nhân viên thật) là thử. Nhân viên thử: người tạo riêng để thử.
 */
export default function TestDataPage() {
  const { can } = useAuth();
  const allowed = can('backup.manage');
  const sites = useApi<TestSite[]>(allowed ? '/api/admin/test-sites' : null);
  const emps = useApi<TestEmp[]>(allowed ? '/api/admin/test-employees' : null);
  const [qs, setQs] = useState('');
  const [qe, setQe] = useState('');
  const foundSites = useApi<{ items: FoundSite[] }>(
    allowed && qs.trim().length >= 2 ? `/api/sites?pageSize=8&q=${encodeURIComponent(qs.trim())}` : null,
  );
  const foundEmps = useApi<{ items: FoundEmp[] }>(
    allowed && qe.trim().length >= 2 ? `/api/employees?pageSize=8&q=${encodeURIComponent(qe.trim())}` : null,
  );
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState('');

  if (!allowed)
    return (
      <>
        <PageHeader title="Mục tiêu thử" />
        <p className="text-sm text-muted">Chỉ quản trị hệ thống dùng được mục này.</p>
      </>
    );

  const reload = () => {
    sites.reload();
    emps.reload();
  };
  async function act(path: string, body: unknown, done: string) {
    setBusy(true);
    setMsg('');
    const r = await postJson<unknown>(path, body);
    setBusy(false);
    setMsg(r.error ?? done);
    if (!r.error) reload();
    return !r.error;
  }

  const siteList = sites.data ?? [];
  const empList = emps.data ?? [];
  const total = [...siteList, ...empList].reduce((n, x) => n + x.total, 0);
  const siteIds = new Set(siteList.map((s) => s.id));
  const empIds = new Set(empList.map((e) => e.id));

  return (
    <>
      <PageHeader
        title="Mục tiêu thử"
        sub="Mục tiêu thử: mọi dữ liệu phát sinh tại đó (kể cả do nhân viên thật chấm công, xếp ca, điều động, làm đơn) là dữ liệu thử. Nhân viên thử: người tạo riêng để thử (không bật cho nhân viên thật). Báo cáo và bảng lương bỏ qua mục tiêu thử và nhân viên thử; một nút xóa sạch dữ liệu thử của tất cả. Xóa xong mới tắt được chế độ thử."
      />
      {msg ? <p className="mb-3 text-[14px]">{msg}</p> : null}

      <section className="glass mb-4 space-y-3 p-4 lg:p-5 text-[14px]">
        <h2 className="text-[15px] font-semibold">Xóa toàn bộ dữ liệu thử</h2>
        <p className="text-muted">
          {total > 0
            ? `Còn ${total} dòng dữ liệu thử ở ${siteList.filter((s) => s.total).length} mục tiêu và ${empList.filter((e) => e.total).length} nhân viên. Hệ thống sao lưu trước rồi mới xóa; nhật ký vết, hồ sơ và tài khoản giữ nguyên.`
            : 'Không còn dữ liệu thử.'}
        </p>
        {total > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="input"
              placeholder="Gõ XOA để xác nhận"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
            <button
              className="btn btn-accent"
              disabled={busy || confirm.trim().toUpperCase() !== 'XOA'}
              onClick={() =>
                void act(
                  '/api/admin/test-data/purge',
                  { confirm },
                  'Đã sao lưu và xóa sạch dữ liệu thử.',
                ).then((ok) => ok && setConfirm(''))
              }
            >
              Xóa dữ liệu thử
            </button>
          </div>
        ) : null}
      </section>

      <section className="glass mb-4 space-y-3 p-4 lg:p-5 text-[14px]">
        <h2 className="text-[15px] font-semibold">Mục tiêu thử</h2>
        <input
          className="input w-full max-w-md"
          placeholder="Gõ tên hoặc mã mục tiêu (từ 2 ký tự) để bật chế độ thử"
          value={qs}
          onChange={(e) => setQs(e.target.value)}
        />
        {(foundSites.data?.items ?? []).map((s) => (
          <div key={s.id} className="flex items-center gap-3">
            <span>
              {s.name} <span className="text-muted">({s.code})</span>
            </span>
            {siteIds.has(s.id) ? (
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
        <StateNote loading={sites.loading && !sites.data} error={sites.error}>
          {siteList.length === 0 ? <p className="text-muted">Chưa có mục tiêu nào ở chế độ thử.</p> : null}
          {siteList.map((s) => (
            <Row
              key={s.id}
              title={`${s.name} (${s.code})`}
              total={s.total}
              items={s.items}
              busy={busy}
              onDisable={() =>
                void act(
                  `/api/admin/test-sites/${s.id}/disable`,
                  {},
                  'Đã tắt chế độ thử, mục tiêu trở lại bình thường.',
                )
              }
            />
          ))}
        </StateNote>
      </section>

      <section className="glass mb-4 space-y-3 p-4 lg:p-5 text-[14px]">
        <h2 className="text-[15px] font-semibold">Nhân viên thử</h2>
        <input
          className="input w-full max-w-md"
          placeholder="Gõ tên nhân viên (từ 2 ký tự) để đánh dấu thử"
          value={qe}
          onChange={(e) => setQe(e.target.value)}
        />
        {(foundEmps.data?.items ?? []).map((e) => (
          <div key={e.id} className="flex items-center gap-3">
            <span>
              {e.fullName} <span className="text-muted">({e.code})</span>
            </span>
            {empIds.has(e.id) ? (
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
        <StateNote loading={emps.loading && !emps.data} error={emps.error}>
          {empList.length === 0 ? <p className="text-muted">Chưa có nhân viên thử.</p> : null}
          {empList.map((e) => (
            <Row
              key={e.id}
              title={`${e.name} (${e.code})`}
              total={e.total}
              items={e.items}
              busy={busy}
              onDisable={() =>
                void act(`/api/admin/test-employees/${e.id}/disable`, {}, 'Đã tắt chế độ thử cho nhân viên.')
              }
            />
          ))}
        </StateNote>
      </section>
    </>
  );
}

function Row({
  title,
  total,
  items,
  busy,
  onDisable,
}: {
  title: string;
  total: number;
  items: Item[];
  busy: boolean;
  onDisable: () => void;
}) {
  return (
    <div className="border-t border-black/5 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <b>{title}</b>
        <Pill cls="p-warn">Đang thử</Pill>
        <span className="text-muted">{total} dòng dữ liệu thử</span>
        {total === 0 ? (
          <button className="btn !px-2 !py-1" disabled={busy} onClick={onDisable}>
            Tắt chế độ thử
          </button>
        ) : null}
      </div>
      {total > 0 ? (
        <ul className="mt-1 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
          {items
            .filter((i) => i.rows > 0)
            .map((i) => (
              <li key={i.key} className="flex justify-between gap-3">
                <span>{i.label}</span>
                <b>{i.rows}</b>
              </li>
            ))}
        </ul>
      ) : null}
    </div>
  );
}
