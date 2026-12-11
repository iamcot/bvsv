'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSiteNames } from '../lib/alerts';
import { readError, useApi } from '../lib/use-api';
import { apiFetch } from '../lib/auth';
import { Pill } from './ui';
import { Select } from './select';

type Page<T> = { items: T[]; total: number };
type Unit = { id: string; parentId: string | null; kind: 'company' | 'region' | 'branch'; name: string };
type Site = { id: string; name: string };
type Shift = { id: string; name: string; startTime: string; endTime: string; isActive: boolean };
type Emp = {
  id: string;
  fullName: string;
  title: string | null;
  orgUnit: { id: string; name: string };
  assignments?: { site: { id: string; name: string } }[];
};
type RosterEntry = {
  employee: { id: string };
  siteId: string;
  shift: { id: string; code: string };
  status: string;
};
type DispatchItem = {
  employee: { id: string };
  toSite: { name: string };
  workDate: string | null;
  status: string;
};
type UserRow = {
  id: string;
  username: string;
  fullName: string;
  roles: { roleCode: string; orgUnitId: string }[];
  sites: { siteId: string }[];
};

const todayVN = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const COMMANDER_ROLES = ['field_officer', 'site_commander'];

/**
 * Luồng điều phối buổi sáng: có yêu cầu điều động từ chỉ huy → chọn mục tiêu cần người, ngày, ca →
 * chọn khu vực → (tùy chọn) chọn chỉ huy → thấy nhân viên của khu vực kèm tình trạng rảnh/bận → tick và điều động.
 * Tình trạng suy ra từ lịch ca và lệnh điều động trong ngày; chưa có API "nhân viên rảnh" riêng.
 */
export type DispatchPrefill = {
  site?: string;
  date?: string;
  shift?: string;
  reason?: string;
  /** Cảnh báo/yêu cầu bù người: lệnh tạo xong tự gắn vào và đóng khi đủ. */
  alert?: string;
  /** Số người còn cần (giới hạn số người được chọn). */
  need?: number;
};

export function DispatchFinder({
  onDone,
  prefill,
  returnTo,
}: {
  onDone: () => void;
  prefill?: DispatchPrefill;
  returnTo?: { href: string; label: string } | null;
}) {
  const units = useApi<Unit[]>('/api/org-units');
  const sites = useApi<Page<Site>>('/api/sites?pageSize=200&isActive=true');
  const shifts = useApi<Shift[]>('/api/shift-templates');
  const siteName = useSiteNames();

  const [toSiteId, setToSiteId] = useState(prefill?.site ?? '');
  const [workDate, setWorkDate] = useState(prefill?.date || todayVN);
  const [shiftId, setShiftId] = useState(prefill?.shift ?? '');
  const [reason, setReason] = useState(prefill?.reason ?? '');
  const [regionId, setRegionId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [commanderId, setCommanderId] = useState('');
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [onlyFree, setOnlyFree] = useState(true);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const all = units.data ?? [];
  const regions = all.filter((u) => u.kind === 'region');
  const branches = all.filter((u) => u.kind === 'branch' && (!regionId || u.parentId === regionId));
  const scopeUnit = branchId || regionId;

  const emps = useApi<Page<Emp>>(
    scopeUnit
      ? `/api/employees?pageSize=200&status=active&orgUnitId=${scopeUnit}${dq ? `&q=${encodeURIComponent(dq)}` : ''}`
      : null,
  );
  const roster = useApi<RosterEntry[]>(
    scopeUnit && workDate ? `/api/roster?from=${workDate}&to=${workDate}` : null,
  );
  const dispatches = useApi<Page<DispatchItem>>(scopeUnit ? '/api/dispatches?pageSize=200' : null);
  // Chỉ huy của khu vực: cần quyền xem tài khoản; không có thì ẩn bộ lọc này.
  const cmdA = useApi<Page<UserRow>>(scopeUnit ? '/api/users?pageSize=200&roleCode=site_commander' : null);
  const cmdB = useApi<Page<UserRow>>(scopeUnit ? '/api/users?pageSize=200&roleCode=field_officer' : null);

  // Tập id đơn vị con của vùng đang chọn, để lọc chỉ huy thuộc khu vực.
  const subtree = useMemo(() => {
    const set = new Set<string>();
    const walk = (id: string) => {
      set.add(id);
      all.filter((u) => u.parentId === id).forEach((c) => walk(c.id));
    };
    if (scopeUnit) walk(scopeUnit);
    return set;
  }, [all, scopeUnit]);
  const commanders = [...(cmdA.data?.items ?? []), ...(cmdB.data?.items ?? [])]
    .filter((u, i, arr) => arr.findIndex((x) => x.id === u.id) === i)
    .filter((u) => u.roles.some((r) => COMMANDER_ROLES.includes(r.roleCode) && subtree.has(r.orgUnitId)));
  const commander = commanders.find((c) => c.id === commanderId);
  const commanderSites = new Set((commander?.sites ?? []).map((s) => s.siteId));

  const rows = useMemo(() => {
    const byEmp = new Map<string, RosterEntry[]>();
    for (const r of roster.data ?? [])
      if (r.status !== 'cancelled') byEmp.set(r.employee.id, [...(byEmp.get(r.employee.id) ?? []), r]);
    const dispatched = new Map<string, string>();
    for (const d of dispatches.data?.items ?? [])
      if (d.workDate === workDate && d.status !== 'cancelled') dispatched.set(d.employee.id, d.toSite.name);
    return (emps.data?.items ?? [])
      .filter((e) => !commander || (e.assignments ?? []).some((a) => commanderSites.has(a.site.id)))
      .map((e) => {
        const ents = byEmp.get(e.id) ?? [];
        const same = ents.find((x) => x.shift.id === shiftId);
        const state: 'free' | 'busy' | 'dispatched' = dispatched.has(e.id)
          ? 'dispatched'
          : ents.length
            ? 'busy'
            : 'free';
        return { e, state, same, ents, dispatchedTo: dispatched.get(e.id) };
      })
      .filter((r) => !onlyFree || r.state === 'free')
      .sort(
        (a, b) =>
          ['free', 'busy', 'dispatched'].indexOf(a.state) - ['free', 'busy', 'dispatched'].indexOf(b.state) ||
          a.e.fullName.localeCompare(b.e.fullName, 'vi'),
      );
  }, [emps.data, roster.data, dispatches.data, workDate, shiftId, onlyFree, commanderId, commanders.length]);

  function toggle(id: string) {
    setPicked((p) => {
      const n = new Set(p);
      if (!n.delete(id)) {
        if (prefill?.need && n.size >= prefill.need) return p;
        n.add(id);
      }
      return n;
    });
  }

  async function submit() {
    setBusy(true);
    const out: string[] = [];
    for (const id of picked) {
      const name = rows.find((r) => r.e.id === id)?.e.fullName ?? id;
      try {
        const res = await apiFetch('/api/dispatches', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            employeeId: id,
            toSiteId,
            workDate,
            shiftTemplateId: shiftId,
            reason: reason.trim(),
          }),
        });
        if (!res.ok) {
          out.push(`✗ ${name}: ${await readError(res)}`);
          continue;
        }
        let line = `✓ ${name}: đã tạo lệnh`;
        if (prefill?.alert) {
          const d = (await res.json()) as { id: string };
          const g = await apiFetch(`/api/alerts/${prefill.alert}/reassign`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ dispatchId: d.id }),
          });
          line += g.ok ? ', đã gắn vào yêu cầu' : ` (chưa gắn vào yêu cầu: ${await readError(g)})`;
        }
        out.push(line);
      } catch {
        out.push(`✗ ${name}: không kết nối được máy chủ`);
      }
    }
    setResult(out);
    setBusy(false);
    setPicked(new Set());
    roster.reload();
    dispatches.reload();
    onDone();
  }

  const ready = toSiteId && workDate && shiftId && reason.trim() && picked.size > 0;

  return (
    <div className="glass mb-4 space-y-3 p-3.5">
      <h2 className="hud">1. Yêu cầu từ chỉ huy</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-[13px]">
          Mục tiêu cần người
          <Select className="input mt-1" value={toSiteId} onChange={(e) => setToSiteId(e.target.value)}>
            <option value="">Chọn…</option>
            {(sites.data?.items ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-[13px]">
          Ngày công
          <input
            type="date"
            className="input mt-1"
            value={workDate}
            onChange={(e) => setWorkDate(e.target.value)}
          />
        </label>
        <label className="text-[13px]">
          Ca
          <Select className="input mt-1" value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
            <option value="">Chọn…</option>
            {(shifts.data ?? [])
              .filter((s) => s.isActive)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.startTime}–{s.endTime})
                </option>
              ))}
          </Select>
        </label>
        <label className="text-[13px]">
          Lý do
          <input
            className="input mt-1"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={255}
          />
        </label>
      </div>

      <h2 className="hud">2. Tìm người ở khu vực</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-[13px]">
          Khu vực
          <Select
            className="input mt-1"
            value={regionId}
            onChange={(e) => {
              setRegionId(e.target.value);
              setBranchId('');
              setCommanderId('');
              setPicked(new Set());
            }}
          >
            <option value="">Chọn miền…</option>
            {regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-[13px]">
          Chi nhánh
          <Select
            className="input mt-1"
            value={branchId}
            onChange={(e) => {
              setBranchId(e.target.value);
              setCommanderId('');
              setPicked(new Set());
            }}
            disabled={!regionId}
          >
            <option value="">Cả miền</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </label>
        {commanders.length > 0 || commanderId ? (
          <label className="text-[13px]">
            Cán bộ chỉ huy
            <Select
              className="input mt-1"
              value={commanderId}
              onChange={(e) => {
                setCommanderId(e.target.value);
                setPicked(new Set());
              }}
            >
              <option value="">Tất cả</option>
              {commanders.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName}
                </option>
              ))}
            </Select>
          </label>
        ) : null}
        <label className="text-[13px]">
          Tìm tên
          <input className="input mt-1" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      <label className="flex items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          className="accent-brand-600"
          checked={onlyFree}
          onChange={(e) => setOnlyFree(e.target.checked)}
        />{' '}
        Chỉ người rảnh (chưa có ca, chưa bị điều trong ngày). Bỏ chọn để thấy cả người đang có ca: điều họ đi
        sẽ làm thủng mục tiêu hiện tại.
      </label>

      {!scopeUnit ? <p className="text-[13px] text-muted">Chọn khu vực để xem nhân viên.</p> : null}
      {emps.error ? (
        <p role="alert" className="text-[13px] text-red-700">
          {emps.error}
        </p>
      ) : null}
      {scopeUnit ? (
        <div className="max-h-[360px] overflow-y-auto rounded-md border border-[var(--c-line)]">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="th w-8" />
                <th className="th">Nhân viên</th>
                <th className="th">Chi nhánh</th>
                <th className="th">Mục tiêu hiện tại</th>
                <th className="th">Tình trạng ngày {workDate.split('-').reverse().join('/')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ e, state, same, ents, dispatchedTo }) => (
                <tr key={e.id} className="hover:bg-brand-500/5">
                  <td className="td">
                    <input
                      type="checkbox"
                      aria-label={`Chọn ${e.fullName}`}
                      className="accent-brand-600"
                      checked={picked.has(e.id)}
                      disabled={
                        state === 'dispatched' ||
                        (!picked.has(e.id) && Boolean(prefill?.need) && picked.size >= (prefill?.need ?? 0))
                      }
                      onChange={() => toggle(e.id)}
                    />
                  </td>
                  <td className="td font-semibold">
                    {e.fullName}
                    <div className="text-xs font-normal text-muted">{e.title ?? ''}</div>
                  </td>
                  <td className="td">{e.orgUnit.name}</td>
                  <td className="td text-muted">
                    {(e.assignments ?? []).map((a) => a.site.name).join(', ') || '–'}
                  </td>
                  <td className="td">
                    {state === 'free' ? <Pill cls="p-ok">Rảnh</Pill> : null}
                    {state === 'dispatched' ? (
                      <Pill cls="p-idle">Đã được điều tới {dispatchedTo}</Pill>
                    ) : null}
                    {state === 'busy' ? (
                      <Pill cls="p-warn">
                        {same ? 'Đã có ca này' : 'Có ca khác'} tại {siteName(ents[0]!.siteId)}
                      </Pill>
                    ) : null}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && !emps.loading ? (
                <tr>
                  <td colSpan={5} className="td py-6 text-center text-muted">
                    Không có nhân viên phù hợp. {onlyFree ? 'Thử bỏ lọc "chỉ người rảnh".' : ''}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-accent" disabled={!ready || busy} onClick={() => void submit()}>
          {busy ? 'Đang tạo…' : `Điều động ${picked.size || ''} người`}
        </button>
        {!ready ? (
          <span className="text-xs text-muted">Cần mục tiêu, ca, lý do và chọn ít nhất một người.</span>
        ) : null}
        {prefill?.need ? (
          <span className="text-xs text-muted">
            Yêu cầu cần {prefill.need} người · đã chọn {picked.size}/{prefill.need}
          </span>
        ) : null}
      </div>
      {result.length ? (
        <ul className="text-[13px]">
          {result.map((r, i) => (
            <li key={i} className={r.startsWith('✗') ? 'text-red-700' : 'text-green-800'}>
              {r}
            </li>
          ))}
        </ul>
      ) : null}
      {result.some((r) => r.startsWith('✓')) && returnTo ? (
        <a className="btn btn-accent" href={returnTo.href}>
          ← Quay lại {returnTo.label}
        </a>
      ) : null}
    </div>
  );
}
