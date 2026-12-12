'use client';

import { useEffect, useMemo, useState } from 'react';
import { readError, useApi } from '../lib/use-api';
import { apiFetch } from '../lib/auth';
import { postDispatch, type Unmet } from '../lib/dispatch-post';
import { useAuth } from './auth-provider';
import { UnmetList } from './dispatch-exception';
import { Pill } from './ui';
import { Select } from './select';
import { DateInput } from './antd-inputs';

type Page<T> = { items: T[]; total: number };
type Unit = { id: string; parentId: string | null; kind: 'company' | 'region' | 'branch'; name: string };
type Site = { id: string; name: string };
type Shift = { id: string; name: string; startTime: string; endTime: string; isActive: boolean };
type Candidate = {
  id: string;
  fullName: string;
  title: string | null;
  orgUnit: { id: string; name: string };
  sites: { id: string; name: string }[];
  distanceKm: number | null;
  tier: 0 | 1 | 2 | 3;
  state: 'free' | 'busy' | 'dispatched';
  sameShift: boolean;
  busyAt: string | null;
  dispatchedTo: string | null;
};
type Candidates = {
  radiusKm: number;
  target: { id: string; name: string; hasCoords: boolean };
  total: number;
  items: Candidate[];
};
type UserRow = {
  id: string;
  username: string;
  fullName: string;
  roles: { roleCode: string; orgUnitId: string }[];
  sites: { siteId: string }[];
};

const TIER: Record<0 | 1 | 2 | 3, (r: number) => string> = {
  0: (r) => `trong ${r} km`,
  1: () => 'cùng chi nhánh',
  2: () => 'cùng miền',
  3: () => 'xa',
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
  const [radius, setRadius] = useState('');
  const [dRadius, setDRadius] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<string[]>([]);
  const { can } = useAuth();
  const canException = can('dispatch.exception');
  const [blocked, setBlocked] = useState<{ id: string; name: string; unmet: Unmet[] }[]>([]);
  const [exceptionReason, setExceptionReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    const t = setTimeout(() => setDRadius(radius.trim()), 400);
    return () => clearTimeout(t);
  }, [radius]);

  const all = units.data ?? [];
  const regions = all.filter((u) => u.kind === 'region');
  const branches = all.filter((u) => u.kind === 'branch' && (!regionId || u.parentId === regionId));
  const scopeUnit = branchId || regionId;

  // Gợi ý theo mục tiêu cần người: rảnh trước, rồi gần (bán kính km), cùng chi nhánh, cùng miền.
  const radiusOk = /^\d{1,3}$/.test(dRadius) && Number(dRadius) >= 1;
  const cand = useApi<Candidates>(
    toSiteId && workDate
      ? `/api/dispatches/candidates?toSiteId=${toSiteId}&workDate=${workDate}&onlyFree=${onlyFree}` +
          (shiftId ? `&shiftTemplateId=${shiftId}` : '') +
          (scopeUnit ? `&unitId=${scopeUnit}` : '') +
          (dq ? `&q=${encodeURIComponent(dq)}` : '') +
          (radiusOk ? `&radiusKm=${dRadius}` : '')
      : null,
  );
  // Chỉ huy của khu vực: cần quyền xem tài khoản; không có thì ẩn bộ lọc này.
  const cmdA = useApi<Page<UserRow>>(scopeUnit ? '/api/users?pageSize=200&roleCode=site_commander' : null);
  const cmdB = useApi<Page<UserRow>>(scopeUnit ? '/api/users?pageSize=200&roleCode=field_officer' : null);
  const radiusKm = cand.data?.radiusKm ?? 30;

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

  const rows = useMemo(
    () => (cand.data?.items ?? []).filter((e) => !commander || e.sites.some((x) => commanderSites.has(x.id))),
    [cand.data, commanderId, commanders.length],
  );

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

  async function submit(approveIds?: Set<string>) {
    setBusy(true);
    const out: string[] = [];
    const nextBlocked: { id: string; name: string; unmet: Unmet[] }[] = [];
    const ids = approveIds ? [...approveIds] : [...picked];
    for (const id of ids) {
      const name = rows.find((r) => r.id === id)?.fullName ?? blocked.find((b) => b.id === id)?.name ?? id;
      const r = await postDispatch({
        employeeId: id,
        toSiteId,
        workDate,
        shiftTemplateId: shiftId,
        reason: reason.trim(),
        ...(approveIds ? { exceptionApproved: true, exceptionReason: exceptionReason.trim() } : {}),
      });
      if (r.kind === 'unmet') {
        if (canException) nextBlocked.push({ id, name, unmet: r.unmet });
        out.push(
          `✗ ${name}: chưa đạt tiêu chuẩn của mục tiêu (${r.unmet.map((u) => u.label).join(', ')})` +
            (canException ? '' : ', cần người có quyền duyệt ngoại lệ'),
        );
        continue;
      }
      if (r.kind === 'error') {
        out.push(`✗ ${name}: ${r.message}`);
        continue;
      }
      let line = `✓ ${name}: đã tạo lệnh`;
      if (prefill?.alert) {
        const g = await apiFetch(`/api/alerts/${prefill.alert}/reassign`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ dispatchId: r.data.id }),
        });
        line += g.ok ? ', đã gắn vào yêu cầu' : ` (chưa gắn vào yêu cầu: ${await readError(g)})`;
      }
      out.push(line);
    }
    setResult(out);
    setBlocked(nextBlocked);
    setBusy(false);
    setPicked(new Set());
    cand.reload();
    onDone();
  }

  const ready = toSiteId && workDate && shiftId && reason.trim() && picked.size > 0;

  return (
    <div className="glass mb-4 space-y-3 p-4 lg:p-5">
      <h2 className="text-base font-semibold">1. Yêu cầu từ chỉ huy</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-[14px]">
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
        <label className="text-[14px]">
          Ngày công
          <DateInput value={workDate} onChange={(v) => setWorkDate(v)} />
        </label>
        <label className="text-[14px]">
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
        <label className="text-[14px]">
          Lý do
          <input
            className="input mt-1"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={255}
          />
        </label>
      </div>

      <h2 className="text-base font-semibold">
        2. Tìm người (ưu tiên rảnh, gần mục tiêu, cùng chi nhánh, cùng miền)
      </h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-[14px]">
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
            <option value="">Mọi miền</option>
            {regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-[14px]">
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
          <label className="text-[14px]">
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
        <label className="text-[14px]">
          Tìm tên
          <input className="input mt-1" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="text-[14px]">
          Bán kính ưu tiên (km)
          <input
            className="input mt-1"
            inputMode="numeric"
            placeholder={String(radiusKm)}
            value={radius}
            onChange={(e) => setRadius(e.target.value.replace(/\D/g, '').slice(0, 3))}
          />
        </label>
      </div>
      <label className="flex items-center gap-2 text-[14px]">
        <input
          type="checkbox"
          className="accent-brand-600"
          checked={onlyFree}
          onChange={(e) => setOnlyFree(e.target.checked)}
        />{' '}
        Chỉ người rảnh (chưa có ca, chưa bị điều trong ngày). Bỏ chọn để thấy cả người đang có ca: điều họ đi
        sẽ làm thủng mục tiêu hiện tại.
      </label>

      {!toSiteId ? <p className="text-[14px] text-muted">Chọn mục tiêu cần người để xem gợi ý.</p> : null}
      {cand.data && !cand.data.target.hasCoords ? (
        <p className="text-[14px] text-amber-800">
          Mục tiêu chưa có tọa độ nên chưa tính được khoảng cách; đang ưu tiên theo chi nhánh và miền.
        </p>
      ) : null}
      {cand.error ? (
        <p role="alert" className="text-[14px] text-red-700">
          {cand.error}
        </p>
      ) : null}
      {toSiteId ? (
        <div className="max-h-[420px] overflow-y-auto rounded-md border border-[var(--c-line)]">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="th w-8" />
                <th className="th">Nhân viên</th>
                <th className="th">Chi nhánh</th>
                <th className="th">Mục tiêu hiện tại</th>
                <th className="th text-right">Cách</th>
                <th className="th">Tình trạng ngày {workDate.split('-').reverse().join('/')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="hover:bg-brand-500/5">
                  <td className="td">
                    <input
                      type="checkbox"
                      aria-label={`Chọn ${e.fullName}`}
                      className="accent-brand-600"
                      checked={picked.has(e.id)}
                      disabled={
                        e.state === 'dispatched' ||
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
                  <td className="td text-muted">{e.sites.map((x) => x.name).join(', ') || '–'}</td>
                  <td className="td text-right text-xs whitespace-nowrap">
                    {e.distanceKm !== null ? `${e.distanceKm} km` : '–'}
                    <div className="font-sans text-xs text-muted">{TIER[e.tier](radiusKm)}</div>
                  </td>
                  <td className="td">
                    {e.state === 'free' ? <Pill cls="p-ok">Rảnh</Pill> : null}
                    {e.state === 'dispatched' ? (
                      <Pill cls="p-idle">Đã được điều tới {e.dispatchedTo}</Pill>
                    ) : null}
                    {e.state === 'busy' ? (
                      <Pill cls="p-warn">
                        {e.sameShift ? 'Đã có ca này' : 'Có ca khác'} tại {e.busyAt}
                      </Pill>
                    ) : null}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && !cand.loading ? (
                <tr>
                  <td colSpan={6} className="td py-6 text-center text-muted">
                    Không có nhân viên phù hợp. {onlyFree ? 'Thử bỏ lọc "chỉ người rảnh".' : ''}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
          {cand.data && cand.data.total > cand.data.items.length ? (
            <p className="px-3 py-2 text-xs text-muted">
              Hiện {cand.data.items.length}/{cand.data.total} người gần nhất; lọc khu vực hoặc tìm tên để thu
              hẹp.
            </p>
          ) : null}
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
      {blocked.length ? (
        <div className="mt-3 space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3">
          <div className="text-[13px] font-semibold">
            Chưa đạt tiêu chuẩn của khách hàng, có thể duyệt ngoại lệ:
          </div>
          {blocked.map((b) => (
            <div key={b.id} className="text-[13px]">
              <b>{b.name}</b>
              <UnmetList unmet={b.unmet} />
            </div>
          ))}
          <label className="block text-[13px]">
            Lý do duyệt ngoại lệ (ít nhất 5 ký tự)
            <input
              className="input mt-1"
              value={exceptionReason}
              maxLength={255}
              onChange={(e) => setExceptionReason(e.target.value)}
            />
          </label>
          <button
            className="btn btn-accent"
            disabled={busy || exceptionReason.trim().length < 5}
            onClick={() => void submit(new Set(blocked.map((b) => b.id)))}
          >
            Duyệt ngoại lệ và điều {blocked.length} người
          </button>
        </div>
      ) : null}
      {result.length ? (
        <ul className="text-[14px]">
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
