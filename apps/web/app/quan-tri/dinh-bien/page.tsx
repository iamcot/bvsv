'use client';

import { useSearchParams } from 'next/navigation';
import { useBadgeTab, withCount } from '../../../components/badges';
import { useWorkUnit } from '../../../components/work-unit';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { PageHeader, StateNote } from '../../../components/ui';
import { postJson, sendJson, useApi } from '../../../lib/use-api';
import { Select } from '../../../components/select';
import { link, useQuery } from '../../../lib/return-to';
import { DateInput, Seg } from '../../../components/antd-inputs';
import { PostsDialog } from '../../../components/catalog/site-form';

type SiteRow = {
  id: string;
  code: string;
  name: string;
  customer: { name: string };
  postCount?: number;
  requirementCount?: number;
};
type Site = { id: string; name: string; posts: { id: string; name: string }[] };
type Shift = {
  id: string;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
};
type Req = {
  id: string;
  postId: string;
  shiftTemplateId: string;
  weekdays: number[];
  headcount: number;
  fromDate: string;
  toDate: string | null;
};

const DAYS = [
  [1, 'T2'],
  [2, 'T3'],
  [3, 'T4'],
  [4, 'T5'],
  [5, 'T6'],
  [6, 'T7'],
  [7, 'CN'],
] as const;
const dayText = (w: number[]) =>
  w.length === 7
    ? 'Cả tuần'
    : DAYS.filter(([n]) => w.includes(n))
        .map(([, l]) => l)
        .join(' ');
const vn = (d: string) => d.split('-').reverse().join('/');
const today = () => new Date().toISOString().slice(0, 10);

type Form = {
  id: string | null;
  postId: string;
  shiftTemplateId: string;
  weekdays: number[];
  headcount: string;
  fromDate: string;
  toDate: string;
};

export default function StaffingPage() {
  const { can } = useAuth();
  // Định biên chỉ quản trị hệ thống sửa (quyền staffing.write); vai trò khác chỉ xem.
  const canWrite = can('staffing.write');
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { scoped } = useWorkUnit();
  const sites = useApi<{ items: SiteRow[] }>(
    scoped(`/api/sites?pageSize=200&isActive=true${debounced ? `&q=${encodeURIComponent(debounced)}` : ''}`),
  );
  const [siteId, setSiteId] = useState('');
  const qFilter = useSearchParams().get('filter');
  const [noReq, setNoReq] = useState(qFilter === 'noRequirement');
  useEffect(() => {
    if (qFilter) setNoReq(qFilter === 'noRequirement');
  }, [qFilter]);
  const nNoReq = useBadgeTab('noRequirement');
  const query = useQuery();
  useEffect(() => {
    const s = query?.get('site');
    if (s) setSiteId(s);
  }, [query]);
  const site = useApi<Site>(siteId ? `/api/sites/${siteId}` : null);
  const reqs = useApi<Req[]>(siteId ? `/api/sites/${siteId}/requirements` : null);
  // Số lượng ghi trên hợp đồng đang hiệu lực của từng vị trí: chỉ để gợi ý số người, không phải số người.
  const postQty = useApi<
    { id: string; contractQuantity: number; contractHours: number | null; contractSchedule: string | null }[]
  >(siteId ? `/api/sites/${siteId}/posts` : null);
  const qtyOf = (postId: string) => postQty.data?.find((x) => x.id === postId)?.contractQuantity ?? 0;
  const shifts = useApi<Shift[]>('/api/shift-templates');
  const activeShifts = (shifts.data ?? []).filter((s) => s.isActive);
  const shiftName = (id: string) => {
    const s = (shifts.data ?? []).find((x) => x.id === id);
    return s ? `${s.name} (${s.startTime}–${s.endTime})` : '—';
  };

  const [form, setForm] = useState<Form | null>(null);
  const [postsOpen, setPostsOpen] = useState(false);
  const viewPosts = useSearchParams().get('view') === 'vi-tri';
  const [err, setErr] = useState('');
  const [syncMsg, setSyncMsg] = useState('');
  const [syncing, setSyncing] = useState(false);
  async function syncFromContracts() {
    setSyncing(true);
    const { data, error } = await postJson<{
      contracts: number;
      created: number;
      updated: number;
      postsCreated: number;
      skipped: number;
    }>('/api/contracts-sync-requirements', {});
    setSyncing(false);
    setSyncMsg(
      error ??
        `Đã kiểm tra ${data!.contracts} hợp đồng đang hiệu lực: tạo ${data!.postsCreated} vị trí gác mới, gắn ${data!.updated} dòng hợp đồng vào vị trí, ${data!.skipped} dòng chưa có tên vị trí. Với mỗi vị trí, bấm "+ ca" để thêm định biên nhanh.`,
    );
    sites.reload();
    reqs.reload();
  }
  const hoursOf = (s: Shift) => {
    const [a, b] = [s.startTime, s.endTime].map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)));
    return ((((b! - a!) % 1440) + 1440) % 1440) / 60 || 24;
  };
  /** Ca gợi ý cho vị trí chưa có định biên: ca có độ dài khớp loại vị trí (12/24 → ca 12 giờ); không khớp thì mọi ca. */
  const suggestShifts = (postId: string) => {
    const h = postQty.data?.find((x) => x.id === postId)?.contractHours;
    const match = activeShifts.filter((s) => h && Math.abs(hoursOf(s) - h) < 0.5);
    return match.length ? match : activeShifts;
  };
  async function quickAdd(postId: string, shiftTemplateId: string) {
    const meta = postQty.data?.find((x) => x.id === postId);
    const e2 = await sendJson('POST', `/api/posts/${postId}/requirements`, {
      shiftTemplateId,
      weekdays: meta?.contractSchedule === 'workdays' ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6, 7],
      headcount: Math.max(1, meta?.contractQuantity ?? 1),
      fromDate: today(),
      toDate: null,
    });
    if (e2) return setErr(e2);
    setErr('');
    reqs.reload();
  }
  const startNew = (postId: string) =>
    setForm({
      id: null,
      postId,
      shiftTemplateId: activeShifts[0]?.id ?? '',
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      headcount: String(Math.max(1, qtyOf(postId))),
      fromDate: today(),
      toDate: '',
    });
  const startEdit = (r: Req) =>
    setForm({
      id: r.id,
      postId: r.postId,
      shiftTemplateId: r.shiftTemplateId,
      weekdays: r.weekdays,
      headcount: String(r.headcount),
      fromDate: r.fromDate,
      toDate: r.toDate ?? '',
    });

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const headcount = Number(form.headcount);
    const toDate = form.toDate || null;
    const e2 = form.id
      ? await sendJson('PATCH', `/api/requirements/${form.id}`, {
          weekdays: form.weekdays,
          headcount,
          toDate,
        })
      : await sendJson('POST', `/api/posts/${form.postId}/requirements`, {
          shiftTemplateId: form.shiftTemplateId,
          weekdays: form.weekdays,
          headcount,
          fromDate: form.fromDate,
          toDate,
        });
    if (e2) return setErr(e2);
    setErr('');
    setForm(null);
    reqs.reload();
  }
  async function remove(r: Req) {
    if (!window.confirm('Xóa dòng định biên này?')) return;
    const e2 = await sendJson('DELETE', `/api/requirements/${r.id}`);
    if (e2) window.alert(e2);
    else reqs.reload();
  }
  async function removePost(p: { id: string; name: string }) {
    if (!window.confirm(`Xóa vị trí "${p.name}"? Chỉ xóa được khi chưa có lịch ca hay chấm công.`)) return;
    const e2 = await sendJson('DELETE', `/api/posts/${p.id}`);
    if (e2) window.alert(e2);
    else {
      site.reload();
      reqs.reload();
    }
  }
  const toggleDay = (n: number) =>
    setForm((f) =>
      f
        ? { ...f, weekdays: f.weekdays.includes(n) ? f.weekdays.filter((x) => x !== n) : [...f.weekdays, n] }
        : f,
    );

  return (
    <>
      <PageHeader
        scoped
        title="Định biên"
        sub="Số người cần ở mỗi vị trí gác theo ca và thứ trong tuần. Bảng trực ca và cảnh báo thủng vị trí dựa vào đây. Vị trí gác lấy từ dòng hợp đồng; ca và số người mỗi ca do bạn nhập ở đây, lịch trực chỉ dựa vào định biên."
        actions={
          can('contracts.write') ? (
            <button className="btn" disabled={syncing} onClick={() => void syncFromContracts()}>
              {syncing ? 'Đang đồng bộ…' : 'Đồng bộ vị trí từ hợp đồng'}
            </button>
          ) : null
        }
      />
      {syncMsg ? (
        <p role="status" className="mb-3 text-[14px]">
          {syncMsg}
        </p>
      ) : null}
      {!siteId ? (
        <div className="glass mb-4 p-4 lg:p-5">
          <input
            className="input"
            placeholder="Tìm mục tiêu theo tên, mã hoặc địa chỉ…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Tìm mục tiêu"
          />
          <div className="mt-2">
            <Seg
              value={noReq ? 'no' : 'all'}
              onChange={(v) => setNoReq(v === 'no')}
              options={[
                ['all', 'Tất cả'],
                ['no', withCount('Chưa có định biên', nNoReq)],
              ]}
            />
          </div>
          <p className="mt-2 text-xs text-muted">
            {viewPosts
              ? 'Chọn một mục tiêu rồi bấm “Quản lý vị trí gác” để thêm, đổi tên hoặc xóa vị trí.'
              : canWrite
                ? 'Bấm vào một mục tiêu để xem và sửa định biên từng vị trí gác.'
                : 'Bấm vào một mục tiêu để xem định biên. Chỉ quản trị hệ thống được sửa định biên.'}
          </p>
          <StateNote loading={sites.loading} error={sites.error}>
            <ul className="mt-2 divide-y divide-[rgb(150_120_40/0.12)] text-[14px]">
              {(sites.data?.items ?? [])
                .filter((s) => !noReq || !s.requirementCount)
                .map((s) => (
                  <li key={s.id}>
                    <button
                      className="flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 py-2 text-left hover:bg-[rgb(150_120_40/0.06)]"
                      onClick={() => {
                        setSiteId(s.id);
                        setForm(null);
                      }}
                    >
                      <span className="font-semibold">{s.name}</span>
                      <span className="text-xs text-muted">
                        {s.code} · {s.customer.name}
                      </span>
                      <span
                        className={`ml-auto text-xs ${s.requirementCount ? 'text-muted' : 'font-semibold text-red-700'}`}
                      >
                        {s.postCount ?? 0} vị trí ·{' '}
                        {s.requirementCount ? `${s.requirementCount} dòng định biên` : 'chưa có định biên'}
                      </span>
                    </button>
                  </li>
                ))}
              {sites.data && !sites.data.items.length ? (
                <li className="py-2 text-muted">Không tìm thấy mục tiêu nào.</li>
              ) : null}
            </ul>
          </StateNote>
        </div>
      ) : (
        <div className="glass mb-4 flex flex-wrap items-center gap-3 p-4 lg:p-5">
          <span className="text-xs text-muted">Mục tiêu</span>
          <b className="text-[15px]">{site.data?.name ?? '…'}</b>
          {can('sites.write') ? (
            <button className="btn btn-accent ml-auto !py-1" onClick={() => setPostsOpen(true)}>
              <Plus size={13} /> Quản lý vị trí gác
            </button>
          ) : null}
          <button
            className={`btn !py-1 ${can('sites.write') ? '' : 'ml-auto'}`}
            onClick={() => {
              setSiteId('');
              setForm(null);
            }}
          >
            Đổi mục tiêu
          </button>
        </div>
      )}
      {siteId ? (
        <p className="mb-2 flex gap-3 text-xs">
          <a className="underline" href={link('/quan-tri/bang-truc-ca', { site: siteId })}>
            Xem bảng trực ca
          </a>
          <a className="underline" href={link('/quan-tri/lich-truc', { site: siteId })}>
            Lịch trực mục tiêu này
          </a>
        </p>
      ) : null}
      {siteId ? (
        <StateNote loading={site.loading || reqs.loading} error={site.error || reqs.error}>
          {!site.data?.posts.length ? (
            <p className="text-[14px] text-muted">
              Mục tiêu chưa có vị trí gác.{' '}
              {can('sites.write')
                ? 'Bấm “Quản lý vị trí gác” để thêm.'
                : 'Cần quyền quản lý mục tiêu để thêm vị trí.'}
            </p>
          ) : null}
          {site.data?.posts.map((p) => {
            const rows = (reqs.data ?? []).filter((r) => r.postId === p.id);
            return (
              <div key={p.id} className="glass mb-4 p-4 lg:p-5">
                <div className="mb-2 flex items-center gap-2">
                  <h2 className="text-[15px] text-base font-semibold">{p.name}</h2>
                  {qtyOf(p.id) ? (
                    <span className="text-[13px] text-muted">hợp đồng ghi số lượng {qtyOf(p.id)}</span>
                  ) : null}
                  {canWrite ? (
                    <button
                      className="btn ml-auto !px-2.5 !py-1"
                      disabled={!activeShifts.length}
                      onClick={() => startNew(p.id)}
                    >
                      <Plus size={13} /> Thêm định biên
                    </button>
                  ) : null}
                  {can('sites.write') ? (
                    <button
                      className={`btn !px-2 !py-1 ${canWrite ? '' : 'ml-auto'}`}
                      onClick={() => void removePost(p)}
                      aria-label="Xóa vị trí"
                      title="Xóa vị trí (chỉ khi chưa có lịch ca hay chấm công)"
                    >
                      <Trash2 size={13} />
                    </button>
                  ) : null}
                </div>
                {rows.length ? (
                  <table className="w-full text-[14px]">
                    <thead>
                      <tr>
                        <th className="th">Ca</th>
                        <th className="th">Thứ</th>
                        <th className="th">Số người</th>
                        <th className="th">Hiệu lực</th>
                        <th className="th" />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.id}>
                          <td className="td">{shiftName(r.shiftTemplateId)}</td>
                          <td className="td">{dayText(r.weekdays)}</td>
                          <td className="td">{r.headcount}</td>
                          <td className="td text-xs whitespace-nowrap">
                            {vn(r.fromDate)} → {r.toDate ? vn(r.toDate) : 'không giới hạn'}
                          </td>
                          <td className="td whitespace-nowrap">
                            {canWrite ? (
                              <>
                                <button
                                  className="btn !px-2 !py-1"
                                  onClick={() => startEdit(r)}
                                  aria-label="Sửa"
                                >
                                  <Pencil size={13} />
                                </button>{' '}
                                <button
                                  className="btn !px-2 !py-1"
                                  onClick={() => void remove(r)}
                                  aria-label="Xóa"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="text-[14px] text-muted">
                    <p>Chưa cấu hình định biên cho vị trí này.</p>
                    {canWrite && qtyOf(p.id) ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span>Thêm nhanh theo hợp đồng ({qtyOf(p.id)} người mỗi ca):</span>
                        {suggestShifts(p.id).map((s) => (
                          <button
                            key={s.id}
                            className="btn !px-2.5 !py-1"
                            onClick={() => void quickAdd(p.id, s.id)}
                          >
                            + {s.name} ({s.startTime}–{s.endTime})
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )}
                {form && form.postId === p.id ? (
                  <form
                    onSubmit={save}
                    className="mt-3 grid gap-2 border-t border-[rgb(150_120_40/0.12)] pt-3 sm:grid-cols-2 lg:grid-cols-4"
                  >
                    <label className="text-[14px]">
                      Ca
                      <Select
                        className="input mt-1"
                        value={form.shiftTemplateId}
                        disabled={form.id !== null}
                        onChange={(e) => setForm({ ...form, shiftTemplateId: e.target.value })}
                      >
                        {(form.id ? (shifts.data ?? []) : activeShifts).map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.startTime}–{s.endTime})
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label className="text-[14px]">
                      Số người
                      <input
                        className="input mt-1"
                        type="number"
                        min={0}
                        max={500}
                        required
                        value={form.headcount}
                        onChange={(e) => setForm({ ...form, headcount: e.target.value })}
                      />
                    </label>
                    <label className="text-[14px]">
                      Từ ngày
                      <input
                        className="input mt-1"
                        type="date"
                        required
                        disabled={form.id !== null}
                        value={form.fromDate}
                        onChange={(e) => setForm({ ...form, fromDate: e.target.value })}
                      />
                    </label>
                    <label className="text-[14px]">
                      Đến ngày (bỏ trống nếu không giới hạn)
                      <DateInput value={form.toDate} onChange={(v) => setForm({ ...form, toDate: v })} />
                    </label>
                    <fieldset className="flex flex-wrap gap-3 text-[14px] sm:col-span-2 lg:col-span-4">
                      <legend className="mb-1">Các thứ áp dụng</legend>
                      {DAYS.map(([n, label]) => (
                        <label key={n} className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={form.weekdays.includes(n)}
                            onChange={() => toggleDay(n)}
                          />
                          {label}
                        </label>
                      ))}
                    </fieldset>
                    <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
                      <button type="submit" className="btn btn-accent" disabled={!form.weekdays.length}>
                        {form.id ? 'Lưu' : 'Thêm'}
                      </button>
                      <button type="button" className="btn" onClick={() => setForm(null)}>
                        Hủy
                      </button>
                    </div>
                    {err ? (
                      <p role="alert" className="text-[14px] text-red-700 sm:col-span-2 lg:col-span-4">
                        {err}
                      </p>
                    ) : null}
                  </form>
                ) : null}
              </div>
            );
          })}
        </StateNote>
      ) : null}
      {postsOpen && siteId ? (
        <PostsDialog
          siteId={siteId}
          siteName={site.data?.name ?? ''}
          onClose={() => {
            setPostsOpen(false);
            site.reload();
            reqs.reload();
            sites.reload();
          }}
        />
      ) : null}
    </>
  );
}
