'use client';

import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { DataTable } from '../../../components/data-table';
import { Field, FilterBar, PageHeader, Pager, Pill, StateNote } from '../../../components/ui';
import { useApi } from '../../../lib/use-api';

type Role = { code: string; name: string; unit: string };
type UserRow = {
  id: string;
  username: string;
  fullName: string;
  status: 'active' | 'locked';
  roles: Role[];
  units: number;
  sites: number;
  employees: number;
};
type Page = { items: UserRow[]; total: number };
type Detail = {
  user: { fullName: string; username: string; status: string };
  roles: Role[];
  assignedSites: { code: string; name: string; from: string; to: string | null }[];
  delegations: { from: string; fromUsername: string; until: string; reason: string | null }[];
  effective: {
    unitCount: number;
    siteCount: number;
    employeeCount: number;
    units: { code: string; name: string; kind: string }[];
    sites: { code: string; name: string; unit: string }[];
    sitesTruncated: boolean;
  };
};
type Pick = {
  sites: { id: string; code: string; name: string }[];
  units: { id: string; code: string; name: string }[];
};
type Viewers = {
  items: { id: string; username: string; fullName: string; roles: string[] }[];
  checked: number;
  truncated: boolean;
};

const PAGE_SIZE = 20;
const KIND: Record<string, string> = { company: 'Công ty', region: 'Miền', branch: 'Chi nhánh' };
const fmt = (s: string) =>
  new Date(s).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'short',
  });

export default function ScopePage() {
  const { can } = useAuth();
  const [tab, setTab] = useState<'users' | 'who'>('users');
  if (!can('users.read'))
    return (
      <>
        <PageHeader title="Phạm vi quản lý dữ liệu" />
        <p className="text-sm text-muted">Bạn không có quyền xem tài khoản và phạm vi.</p>
      </>
    );
  return (
    <>
      <PageHeader
        title="Phạm vi quản lý dữ liệu"
        sub="Ai thấy được đơn vị, mục tiêu, nhân sự nào và vì sao: theo vai trò gắn đơn vị, mục tiêu được giao riêng và ủy quyền đang hiệu lực. Chỉ xem; đổi quyền ở Quản lý tài khoản."
      />
      <div className="mb-4 flex gap-2">
        <button className={`btn ${tab === 'users' ? 'btn-accent' : ''}`} onClick={() => setTab('users')}>
          Theo người dùng
        </button>
        <button className={`btn ${tab === 'who' ? 'btn-accent' : ''}`} onClick={() => setTab('who')}>
          Ai thấy mục tiêu / đơn vị này
        </button>
      </div>
      {tab === 'users' ? <ByUser /> : <WhoSees />}
    </>
  );
}

function ByUser() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<string | null>(null);
  const qs = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (q.trim()) qs.set('q', q.trim());
  const list = useApi<Page>(`/api/admin/scope/users?${qs}`);
  const detail = useApi<Detail>(sel ? `/api/admin/scope/users/${sel}` : null);
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));

  return (
    <>
      <FilterBar>
        <Field label="Tìm tài khoản">
          <input
            className="input"
            placeholder="Tên đăng nhập, họ tên, điện thoại"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </Field>
      </FilterBar>
      <StateNote loading={list.loading && !list.data} error={list.error}>
        <DataTable
          rows={list.data?.items ?? []}
          rowKey={(x) => x.id}
          pageSize={PAGE_SIZE}
          activeKey={sel ?? undefined}
          onRowClick={(r) => setSel(r.id)}
          empty="Không có tài khoản nào trong phạm vi của bạn."
          columns={[
            { key: 'u', header: 'Tài khoản', cell: (x) => `${x.fullName} (${x.username})` },
            {
              key: 'r',
              header: 'Vai trò @ đơn vị',
              cell: (x) =>
                x.roles.length ? x.roles.map((r) => `${r.name} @ ${r.unit}`).join('; ') : '(chưa có vai trò)',
            },
            { key: 'un', header: 'Đơn vị thấy', cell: (x) => x.units, align: 'right' },
            { key: 'si', header: 'Mục tiêu thấy', cell: (x) => x.sites, align: 'right' },
            { key: 'em', header: 'Nhân sự thấy', cell: (x) => x.employees, align: 'right' },
            {
              key: 'status',
              header: 'Trạng thái',
              cell: (x) =>
                x.status === 'active' ? <Pill cls="p-ok">Hoạt động</Pill> : <Pill cls="p-bad">Khóa</Pill>,
            },
          ]}
        />
        <Pager page={page} pages={pages} total={list.data?.total} unit="tài khoản" onChange={setPage} />
      </StateNote>

      {sel ? (
        <section className="glass mt-4 space-y-4 p-4 lg:p-5">
          <StateNote loading={detail.loading && !detail.data} error={detail.error}>
            {detail.data ? <DetailView d={detail.data} /> : null}
          </StateNote>
        </section>
      ) : (
        <p className="mt-3 text-sm text-muted">Bấm một dòng để xem chi tiết vì sao người đó thấy dữ liệu.</p>
      )}
    </>
  );
}

function DetailView({ d }: { d: Detail }) {
  const e = d.effective;
  return (
    <>
      <h2 className="text-base font-semibold">
        {d.user.fullName} ({d.user.username}) thấy {e.unitCount} đơn vị, {e.siteCount} mục tiêu,{' '}
        {e.employeeCount} nhân sự
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="mb-1 font-semibold">Nguồn quyền</h3>
          <ul className="list-disc space-y-1 pl-5 text-[14px]">
            {d.roles.map((r, i) => (
              <li key={i}>
                Vai trò <b>{r.name}</b> tại <b>{r.unit}</b>: thấy cả nhánh đơn vị này (nếu là vai trò cấp đơn
                vị)
              </li>
            ))}
            {d.assignedSites.map((s) => (
              <li key={s.code}>
                Được giao mục tiêu <b>{s.name}</b> ({s.from} → {s.to ?? 'chưa kết thúc'})
              </li>
            ))}
            {d.delegations.map((x, i) => (
              <li key={i}>
                Nhận ủy quyền từ <b>{x.from}</b> đến {fmt(x.until)}
                {x.reason ? ` (${x.reason})` : ''}
              </li>
            ))}
            {!d.roles.length && !d.assignedSites.length && !d.delegations.length ? (
              <li>Chưa có nguồn quyền nào: tài khoản không thấy dữ liệu nghiệp vụ.</li>
            ) : null}
          </ul>
        </div>
        <div>
          <h3 className="mb-1 font-semibold">Đơn vị thấy được ({e.unitCount})</h3>
          <p className="max-h-40 overflow-auto text-[14px]">
            {e.units.map((u) => `${u.name} (${KIND[u.kind] ?? u.kind})`).join(', ') || '(không có)'}
          </p>
        </div>
      </div>
      <div>
        <h3 className="mb-1 font-semibold">
          Mục tiêu thấy được ({e.siteCount}){e.sitesTruncated ? ': hiện 300 mục tiêu đầu' : ''}
        </h3>
        <p className="max-h-48 overflow-auto text-[14px]">
          {e.sites.map((s) => `${s.code} - ${s.name}`).join('; ') || '(không có)'}
        </p>
      </div>
    </>
  );
}

function WhoSees() {
  const [term, setTerm] = useState('');
  const [target, setTarget] = useState<{ kind: 'siteId' | 'unitId'; id: string; label: string } | null>(null);
  const pick = useApi<Pick>(
    term.trim().length >= 1 ? `/api/admin/scope/pick?q=${encodeURIComponent(term.trim())}` : null,
  );
  const who = useApi<Viewers>(target ? `/api/admin/scope/viewers?${target.kind}=${target.id}` : null);

  return (
    <>
      <FilterBar>
        <Field label="Tìm mục tiêu hoặc đơn vị (mã hoặc tên)">
          <input className="input" value={term} onChange={(e) => setTerm(e.target.value)} />
        </Field>
      </FilterBar>
      {pick.data && term.trim() ? (
        <div className="mb-4 flex flex-wrap gap-2">
          {pick.data.sites.map((s) => (
            <button
              key={s.id}
              className="btn"
              onClick={() => setTarget({ kind: 'siteId', id: s.id, label: `Mục tiêu ${s.code} - ${s.name}` })}
            >
              Mục tiêu: {s.code} - {s.name}
            </button>
          ))}
          {pick.data.units.map((u) => (
            <button
              key={u.id}
              className="btn"
              onClick={() => setTarget({ kind: 'unitId', id: u.id, label: `Đơn vị ${u.code} - ${u.name}` })}
            >
              Đơn vị: {u.code} - {u.name}
            </button>
          ))}
          {!pick.data.sites.length && !pick.data.units.length ? (
            <span className="text-sm text-muted">Không tìm thấy.</span>
          ) : null}
        </div>
      ) : null}
      {target ? (
        <StateNote loading={who.loading && !who.data} error={who.error}>
          <h2 className="mb-2 text-base font-semibold">{target.label}: những tài khoản đang thấy</h2>
          <DataTable
            rows={who.data?.items ?? []}
            rowKey={(x) => x.id}
            empty="Không có tài khoản nào thấy."
            columns={[
              { key: 'u', header: 'Tài khoản', cell: (x) => `${x.fullName} (${x.username})` },
              { key: 'r', header: 'Vai trò', cell: (x) => x.roles.join(', ') },
            ]}
          />
          {who.data?.truncated ? (
            <p className="mt-2 text-sm text-muted">Chỉ kiểm tra {who.data.checked} tài khoản đầu tiên.</p>
          ) : null}
        </StateNote>
      ) : (
        <p className="text-sm text-muted">Chọn một mục tiêu hoặc đơn vị để xem ai đang thấy nó.</p>
      )}
    </>
  );
}
