'use client';

import { Seg } from '../../../components/antd-inputs';
import { useBadgeTab, withCount } from '../../../components/badges';
import { KeyRound, Lock, Plus, Search, Trash2, Unlock, X } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { EmployeePicker, type EmployeeOption } from '../../../components/employee-picker';
import { useAuth } from '../../../components/auth-provider';
import { DataTable } from '../../../components/data-table';
import { DetailDrawer } from '../../../components/detail-drawer';
import { PageHeader, Pager, Pill, StateNote } from '../../../components/ui';
import {
  ROLE_FALLBACK,
  usersPath,
  type RoleDef,
  type UserRole,
  type UserRow,
  type UserSite,
} from '../../../lib/users-api';
import { apiFetch } from '../../../lib/auth';
import { readError, sendJson, useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';
import { SitePicker } from '../../../components/site-picker';

type Page<T> = { items: T[]; total: number };
type Unit = { id: string; kind: string; name: string; inScope: boolean };
/** Tên mục tiêu theo id (tải riêng, không phụ thuộc danh sách có giới hạn). */
function SiteName({ id }: { id: string }) {
  const r = useApi<{ name: string }>(`/api/sites/${id}`);
  return <>{r.data?.name ?? id}</>;
}

const fmtAt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Chưa đăng nhập';
const todayVN = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

function Detail({
  user,
  roles,
  units,
  onChanged,
  onClose,
}: {
  user: UserRow;
  roles: RoleDef[];
  units: Unit[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const { me, can } = useAuth();
  const [err, setErr] = useState('');
  const [tempPw, setTempPw] = useState('');
  const [roleCode, setRoleCode] = useState('');
  const [unitId, setUnitId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [fromDate, setFromDate] = useState(todayVN);
  const [toDate, setToDate] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [linkChoice, setLinkChoice] = useState<EmployeeOption | null>(null);
  const linked = useApi<EmployeeOption>(user.employeeId ? `/api/employees/${user.employeeId}` : null);
  const self = me.user.id === user.id;
  const roleName = (c: string) => roles.find((r) => r.code === c)?.name ?? c;
  const unitName = (id: string) => units.find((u) => u.id === id)?.name ?? id;
  const needsSite = user.roles.some((r) => roles.find((x) => x.code === r.roleCode)?.siteScoped);
  const patch = (body: { roles?: UserRole[]; sites?: UserSite[] }) =>
    // API kiểm "có vai trò cấp mục tiêu" trên phần roles gửi kèm, nên khi sửa mục tiêu gửi luôn danh sách vai trò hiện có.
    run(
      sendJson(
        'PATCH',
        usersPath.update(user.id),
        body.sites && !body.roles ? { ...body, roles: user.roles } : body,
      ),
    );

  async function run(p: Promise<string | null>) {
    const e = await p;
    setErr(e ?? '');
    if (!e) onChanged();
  }
  async function remove() {
    setConfirmDelete(false);
    const e = await sendJson('DELETE', usersPath.remove(user.id));
    if (e) return setErr(e);
    onClose();
    onChanged();
  }
  async function reset() {
    setConfirmReset(false);
    try {
      const res = await apiFetch(usersPath.resetPassword(user.id), { method: 'POST' });
      if (!res.ok) return setErr(await readError(res));
      const b = (await res.json()) as { temporaryPassword?: string };
      setErr('');
      setTempPw(b.temporaryPassword ?? '');
      onChanged();
    } catch {
      setErr('Không kết nối được máy chủ.');
    }
  }

  return (
    <div className="glass p-4 lg:p-5">
      <div className="flex items-start gap-2">
        <div>
          <div className="text-base font-bold">{user.fullName}</div>
          <div className="text-xs text-muted">
            {user.username} · đăng nhập lần cuối {fmtAt(user.lastLoginAt)}
          </div>
        </div>
        <button aria-label="Đóng" className="ml-auto p-1" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="mt-2">
        <Pill cls={user.status === 'active' ? 'p-ok' : 'p-bad'}>
          {user.status === 'active' ? 'Hoạt động' : 'Đã khóa'}
        </Pill>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {user.status === 'active' ? (
          <button
            className="btn"
            disabled={self}
            title={self ? 'Không tự khóa chính mình' : undefined}
            onClick={() => void run(sendJson('POST', usersPath.lock(user.id)))}
          >
            <Lock size={14} /> Khóa
          </button>
        ) : (
          <button className="btn" onClick={() => void run(sendJson('POST', usersPath.unlock(user.id)))}>
            <Unlock size={14} /> Mở khóa
          </button>
        )}
        {confirmReset ? (
          <>
            <button className="btn btn-accent" onClick={() => void reset()}>
              Xác nhận đặt lại
            </button>
            <button className="btn" onClick={() => setConfirmReset(false)}>
              Không
            </button>
          </>
        ) : (
          <button className="btn" onClick={() => setConfirmReset(true)}>
            <KeyRound size={14} /> Đặt lại mật khẩu
          </button>
        )}
        {can('*') && !self && !confirmDelete ? (
          <button className="btn text-red-700" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={14} /> Xóa
          </button>
        ) : null}
      </div>
      {confirmDelete ? (
        <div className="note-warn mt-2 px-4 py-2 text-[14px]">
          Xóa tài khoản <b>{user.username}</b>? Người này bị đăng xuất, mất mọi vai trò và mục tiêu. Lịch sử
          chấm công và nhật ký vẫn giữ tên. Không khôi phục được trên màn hình này.
          <div className="mt-2 flex gap-2">
            <button className="btn btn-accent" onClick={() => void remove()}>
              Xác nhận xóa
            </button>
            <button className="btn" onClick={() => setConfirmDelete(false)}>
              Không
            </button>
          </div>
        </div>
      ) : null}
      {tempPw ? (
        <div className="note-warn mt-2 px-4 py-2 text-[14px]">
          Mật khẩu tạm (chỉ hiện một lần, hãy gửi riêng cho người dùng):
          <div className="mt-1 text-base font-bold select-all">{tempPw}</div>
        </div>
      ) : null}

      <h3 className="mt-4 mb-1.5 text-base font-semibold">Nhân viên liên kết</h3>
      {user.employeeId && !linkChoice ? (
        <div className="flex items-center gap-2 text-[14px]">
          <b>{linked.data?.fullName ?? 'Đang tải…'}</b>
          {linked.data?.orgUnit ? <span className="text-muted">· {linked.data.orgUnit.name}</span> : null}
          <button
            className="btn ml-auto !px-2 !py-1"
            onClick={() => void run(sendJson('PATCH', usersPath.update(user.id), { employeeId: null }))}
          >
            Gỡ liên kết
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted">
            Chưa liên kết nhân viên. Liên kết để tài khoản gắn với hồ sơ nhân sự (mỗi nhân viên chỉ có một tài
            khoản).
          </p>
          <EmployeePicker value={linkChoice} onChange={setLinkChoice} label="Nhân viên" />
          {linkChoice ? (
            <button
              className="btn btn-accent"
              onClick={() =>
                void run(sendJson('PATCH', usersPath.update(user.id), { employeeId: linkChoice.id }))
              }
            >
              Liên kết
            </button>
          ) : null}
        </div>
      )}

      <h3 className="mt-4 mb-1.5 text-base font-semibold">Vai trò theo đơn vị</h3>
      <ul className="text-[14px]">
        {user.roles.map((r) => (
          <li
            key={`${r.roleCode}-${r.orgUnitId}`}
            className="flex items-center gap-2 border-t border-[var(--c-line)] py-1.5 first:border-0"
          >
            <b>{roleName(r.roleCode)}</b> <span className="text-muted">tại {unitName(r.orgUnitId)}</span>
            <button
              aria-label="Gỡ vai trò"
              className="ml-auto p-1"
              onClick={() =>
                void patch({
                  roles: user.roles.filter(
                    (x) => !(x.roleCode === r.roleCode && x.orgUnitId === r.orgUnitId),
                  ),
                })
              }
            >
              <X size={14} />
            </button>
          </li>
        ))}
        {user.roles.length === 0 ? (
          <li className="text-muted">Chưa có vai trò: tài khoản chưa thấy dữ liệu nào.</li>
        ) : null}
      </ul>
      <form
        className="mt-2 flex flex-wrap items-end gap-2"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void patch({ roles: [...user.roles, { roleCode, orgUnitId: unitId }] });
        }}
      >
        <Select
          className="input w-auto"
          value={roleCode}
          onChange={(e) => setRoleCode(e.target.value)}
          required
          aria-label="Vai trò"
        >
          <option value="">Vai trò…</option>
          {roles
            .filter((r) => r.assignable !== false)
            .map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
        </Select>
        <Select
          className="input w-auto max-w-[200px]"
          value={unitId}
          onChange={(e) => setUnitId(e.target.value)}
          required
          aria-label="Đơn vị"
        >
          <option value="">Đơn vị…</option>
          {units
            .filter((u) => u.inScope)
            .map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
        </Select>
        <button type="submit" className="btn btn-accent">
          <Plus size={14} /> Gán
        </button>
      </form>

      <h3 className="mt-4 mb-1.5 text-base font-semibold">Mục tiêu được giao</h3>
      {needsSite ? (
        <p className="mb-1.5 text-xs text-muted">
          Vai trò cấp mục tiêu chỉ thấy các mục tiêu được giao còn hiệu lực.
        </p>
      ) : null}
      <ul className="text-[14px]">
        {user.sites.map((s) => (
          <li
            key={s.siteId}
            className="flex items-center gap-2 border-t border-[var(--c-line)] py-1.5 first:border-0"
          >
            <b>
              <SiteName id={s.siteId} />
            </b>
            <span className="text-xs text-muted">
              {s.fromDate.split('-').reverse().join('/')} →{' '}
              {s.toDate ? s.toDate.split('-').reverse().join('/') : 'không hạn'}
            </span>
            <button
              aria-label="Gỡ mục tiêu"
              className="ml-auto p-1"
              onClick={() => void patch({ sites: user.sites.filter((x) => x.siteId !== s.siteId) })}
            >
              <X size={14} />
            </button>
          </li>
        ))}
        {user.sites.length === 0 ? <li className="text-muted">Chưa giao mục tiêu nào.</li> : null}
      </ul>
      {!needsSite ? (
        <p className="mt-2 rounded-md bg-surface/60 px-3 py-2 text-xs text-muted">
          Chỉ giao mục tiêu cho vai trò cán bộ nghiệp vụ hoặc chỉ huy mục tiêu. Hãy gán vai trò đó ở trên
          trước. Các vai trò khác (admin, lãnh đạo, hành chính...) thấy mọi mục tiêu theo phạm vi đơn vị,
          không cần giao.
        </p>
      ) : (
        <form
          className="mt-2 flex flex-wrap items-end gap-2"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void patch({
              sites: [
                ...user.sites.filter((x) => x.siteId !== siteId),
                { siteId, fromDate, toDate: toDate || null },
              ],
            });
          }}
        >
          <label className="text-xs text-muted">
            Mục tiêu
            <br />
            <SitePicker className="w-[260px]" value={siteId} onChange={setSiteId} />
          </label>
          <label className="text-xs text-muted">
            Từ ngày
            <br />
            <input
              type="date"
              className="input w-auto"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              required
              aria-label="Từ ngày"
            />
          </label>
          <label className="text-xs text-muted">
            Đến ngày (bỏ trống = không hạn)
            <br />
            <input
              type="date"
              className="input w-auto"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="Đến ngày (bỏ trống = không hạn)"
            />
          </label>
          <button type="submit" className="btn btn-accent">
            <Plus size={14} /> Giao
          </button>
        </form>
      )}
      {err ? (
        <p role="alert" className="mt-3 text-[14px] text-red-700">
          {err}
        </p>
      ) : null}
    </div>
  );
}

export default function UsersPage() {
  return (
    <Suspense fallback={null}>
      <UsersInner />
    </Suspense>
  );
}

function UsersInner() {
  const { can } = useAuth();
  const params = useSearchParams();
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const list = useApi<Page<UserRow>>(usersPath.list(dq, status, page));
  const rolesApi = useApi<RoleDef[]>(usersPath.roles);
  const roles = rolesApi.data ?? ROLE_FALLBACK;
  const units = useApi<Unit[]>('/api/org-units');
  const [sel, setSel] = useState<string | null>(null);
  const user = list.data?.items.find((u) => u.id === sel) ?? null;
  const qFilter = params.get('filter');
  const [noRole, setNoRole] = useState(qFilter === 'noRole');
  useEffect(() => {
    if (qFilter) setNoRole(qFilter === 'noRole');
  }, [qFilter]);
  const nNoRole = useBadgeTab('noRole');

  const [form, setForm] = useState(false);
  const [f, setF] = useState({ username: '', fullName: '', password: '', roleCode: '', unitId: '' });
  const [emp, setEmp] = useState<EmployeeOption | null>(null);

  // Mở từ trang Nhân sự: ?employee=<id>&name=<họ tên> điền sẵn form tạo; ?user=<id> mở chi tiết.
  useEffect(() => {
    const e = params.get('employee');
    const u = params.get('user');
    if (e) {
      setEmp({ id: e, fullName: params.get('name') ?? '' });
      setF((x) => ({ ...x, fullName: params.get('name') ?? x.fullName }));
      setForm(true);
    }
    if (u) setSel(u);
  }, [params]);
  const [createdPw, setCreatedPw] = useState('');
  const [formErr, setFormErr] = useState('');
  const [created, setCreated] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setDq(q);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  async function create(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch(usersPath.create, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          username: f.username.trim(),
          fullName: f.fullName.trim(),
          ...(f.password ? { password: f.password } : {}),
          ...(emp ? { employeeId: emp.id } : {}),
          roles: f.roleCode && f.unitId ? [{ roleCode: f.roleCode, orgUnitId: f.unitId }] : [],
        }),
      });
      if (!res.ok) return setFormErr(await readError(res));
      const b = (await res.json()) as { temporaryPassword?: string };
      setCreatedPw(b.temporaryPassword ?? '');
    } catch {
      return setFormErr('Không kết nối được máy chủ.');
    }
    setCreated(f.username.trim());
    setFormErr('');
    setForm(false);
    setF({ username: '', fullName: '', password: '', roleCode: '', unitId: '' });
    setEmp(null);
    list.reload();
  }

  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / 50));
  const missing = list.error && /404|Not Found|Cannot/i.test(list.error);

  return (
    <>
      <PageHeader
        title="Tài khoản & quyền"
        sub="Mỗi người chỉ thấy nhân sự và mục tiêu thuộc đơn vị mình quản lý. Vai trò cấp mục tiêu cần được giao mục tiêu cụ thể."
        actions={
          can('users.write') || can('*') ? (
            <button className="btn btn-accent" onClick={() => setForm((x) => !x)}>
              <Plus size={15} /> Thêm tài khoản
            </button>
          ) : null
        }
      />
      {created ? (
        <p className="note-ok mb-4 px-4 py-2 text-[14px]">
          Đã tạo tài khoản {created}. Chọn tài khoản trong danh sách để gán thêm vai trò và mục tiêu.
          {createdPw ? (
            <span className="mt-1 block">
              Mật khẩu tạm (chỉ hiện một lần, gửi riêng cho người dùng):{' '}
              <b className="select-all">{createdPw}</b>
            </span>
          ) : null}
        </p>
      ) : null}
      {form ? (
        <form onSubmit={create} className="glass mb-4 grid gap-3 p-4 lg:p-5 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <EmployeePicker
              value={emp}
              label="Liên kết với nhân viên (không bắt buộc)"
              onChange={(e) => {
                setEmp(e);
                if (e && !f.fullName) setF({ ...f, fullName: e.fullName });
              }}
            />
          </div>
          <label className="text-[14px]">
            Tên đăng nhập
            <input
              className="input mt-1"
              value={f.username}
              onChange={(e) => setF({ ...f, username: e.target.value })}
              required
              maxLength={64}
              autoComplete="off"
            />
          </label>
          <label className="text-[14px]">
            Họ tên
            <input
              className="input mt-1"
              value={f.fullName}
              onChange={(e) => setF({ ...f, fullName: e.target.value })}
              required
              maxLength={191}
            />
          </label>
          <label className="text-[14px]">
            Mật khẩu ban đầu (bỏ trống để tạo mật khẩu tạm)
            <input
              className="input mt-1"
              type="password"
              value={f.password}
              onChange={(e) => setF({ ...f, password: e.target.value })}
              minLength={8}
              autoComplete="new-password"
            />
          </label>
          <label className="text-[14px]">
            Vai trò ban đầu
            <Select
              className="input mt-1"
              value={f.roleCode}
              onChange={(e) => setF({ ...f, roleCode: e.target.value })}
            >
              <option value="">Chưa gán</option>
              {roles
                .filter((r) => r.assignable !== false)
                .map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name}
                  </option>
                ))}
            </Select>
          </label>
          <label className="text-[14px]">
            Tại đơn vị
            <Select
              className="input mt-1"
              value={f.unitId}
              onChange={(e) => setF({ ...f, unitId: e.target.value })}
              required={Boolean(f.roleCode)}
            >
              <option value="">Chọn…</option>
              {(units.data ?? [])
                .filter((u) => u.inScope)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </Select>
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" className="btn btn-accent">
              Tạo
            </button>
            <button type="button" className="btn" onClick={() => setForm(false)}>
              Hủy
            </button>
          </div>
          {formErr ? (
            <p role="alert" className="text-[14px] text-red-700 sm:col-span-4">
              {formErr}
            </p>
          ) : null}
        </form>
      ) : null}

      <div className="glass mb-4 flex flex-wrap items-center gap-3 p-4 lg:p-5">
        <div className="relative min-w-[200px] flex-1">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
          <input
            className="input pl-9"
            placeholder="Tìm tên hoặc tên đăng nhập…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <Select
          className="input w-auto"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="Trạng thái"
        >
          <option value="">Mọi trạng thái</option>
          <option value="active">Hoạt động</option>
          <option value="locked">Đã khóa</option>
          <option value="norole">Chưa có vai trò (chờ cấp quyền)</option>
        </Select>
      </div>

      <StateNote
        loading={list.loading && !list.data}
        error={missing ? 'API quản lý tài khoản chưa sẵn sàng trên máy chủ này.' : list.error}
      >
        <div>
          <div>
            <DataTable
              rows={(list.data?.items ?? []).filter((u) => !noRole || u.roles.length === 0)}
              rowKey={(u) => u.id}
              toolbar={
                <Seg
                  value={noRole ? 'noRole' : 'all'}
                  onChange={(v) => setNoRole(v === 'noRole')}
                  options={[
                    ['all', 'Tất cả'],
                    ['noRole', withCount('Chưa có vai trò', nNoRole)],
                  ]}
                />
              }
              pageSize={50}
              onRowClick={(u) => setSel(u.id)}
              activeKey={sel ?? undefined}
              empty="Không có tài khoản nào."
              columns={[
                {
                  key: 'name',
                  header: 'Họ tên',
                  cell: (u) => u.fullName,
                  sort: (u) => u.fullName,
                  className: 'font-semibold',
                },
                {
                  key: 'login',
                  header: 'Đăng nhập',
                  cell: (u) => u.username,
                  sort: (u) => u.username,
                  className: ' text-xs',
                },
                {
                  key: 'role',
                  header: 'Vai trò',
                  cell: (u) =>
                    u.roles.length
                      ? [
                          ...new Set(
                            u.roles.map((r) => roles.find((x) => x.code === r.roleCode)?.name ?? r.roleCode),
                          ),
                        ].join(', ')
                      : '–',
                },
                {
                  key: 'status',
                  header: 'Trạng thái',
                  cell: (u) => (
                    <Pill cls={u.status === 'active' ? 'p-ok' : 'p-bad'}>
                      {u.status === 'active' ? 'Hoạt động' : 'Đã khóa'}
                    </Pill>
                  ),
                  sort: (u) => u.status,
                },
                {
                  key: 'last',
                  header: 'Lần cuối',
                  cell: (u) => fmtAt(u.lastLoginAt),
                  className: ' text-xs whitespace-nowrap',
                },
              ]}
            />
            <Pager page={page} pages={pages} onChange={setPage} />
          </div>
          {user ? (
            <DetailDrawer title={`Tài khoản ${user.username}`} width={560} onClose={() => setSel(null)}>
              <Detail
                key={user.id}
                user={user}
                roles={roles}
                units={units.data ?? []}
                onChanged={list.reload}
                onClose={() => setSel(null)}
              />
            </DetailDrawer>
          ) : null}
        </div>
      </StateNote>
    </>
  );
}
