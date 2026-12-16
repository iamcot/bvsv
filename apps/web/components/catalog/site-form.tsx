'use client';

import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../../lib/auth';
import { useAuth } from '../auth-provider';
import { readError, sendJson, useApi } from '../../lib/use-api';
import { BranchSelect, Field, FormActions, FormError, Modal } from '../form';
import { SiteGeoPicker } from './site-geo-picker';
import { moveBody, ParentSelect } from './parent-select';

type SiteFull = {
  id: string;
  customerId: string;
  customerBranchId: string | null;
  orgUnitId: string;
  code: string;
  name: string;
  address: string | null;
  lat: string | null;
  lng: string | null;
  radiusM: number;
  isSingleGuard: boolean;
  plannedPosts: number | null;
  plannedGuards: number | null;
  groupName: string | null;
  isActive: boolean;
};
type PostRow = { id: string; name: string; sort: number; contractQuantity?: number };

const numOrNull = (s: string) => (s.trim() === '' ? null : Number(s));

/** Tạo mục tiêu mới (có `customerId`) hoặc sửa mục tiêu (có `siteId`). */
export function SiteForm({
  customerId,
  customerBranchId,
  siteId,
  onClose,
  onSaved,
}: {
  customerId?: string;
  /** Tạo mục tiêu mới ngay dưới chi nhánh này của khách. */
  customerBranchId?: string;
  siteId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { can } = useAuth();
  const canStaffing = can('staffing.write');
  const [loaded, setLoaded] = useState(!siteId);
  const [loadErr, setLoadErr] = useState('');
  const [f, setF] = useState({
    code: '',
    name: '',
    address: '',
    orgUnitId: '',
    groupName: '',
    lat: '',
    lng: '',
    radiusM: '150',
    plannedPosts: '',
    plannedGuards: '',
    isSingleGuard: false,
    isActive: true,
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  /** Node cha: `customer:<id>` (chưa gán chi nhánh) hoặc id chi nhánh khách. */
  const [parent, setParent] = useState('');
  const [parent0, setParent0] = useState('');

  useEffect(() => {
    if (!siteId) return;
    void (async () => {
      try {
        const res = await apiFetch(`/api/sites/${siteId}`);
        if (!res.ok) return setLoadErr(await readError(res));
        const s = (await res.json()) as SiteFull;
        setF({
          code: s.code,
          name: s.name,
          address: s.address ?? '',
          orgUnitId: s.orgUnitId,
          groupName: s.groupName ?? '',
          lat: s.lat ?? '',
          lng: s.lng ?? '',
          radiusM: String(s.radiusM),
          plannedPosts: s.plannedPosts === null ? '' : String(s.plannedPosts),
          plannedGuards: s.plannedGuards === null ? '' : String(s.plannedGuards),
          isSingleGuard: s.isSingleGuard,
          isActive: s.isActive,
        });
        const p0 = s.customerBranchId ?? `customer:${s.customerId}`;
        setParent(p0);
        setParent0(p0);
        setLoaded(true);
      } catch {
        setLoadErr('Không kết nối được máy chủ.');
      }
    })();
  }, [siteId]);

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const lat = numOrNull(f.lat);
    const lng = numOrNull(f.lng);
    if ((lat === null) !== (lng === null))
      return setErr('Nhập đủ cả vĩ độ và kinh độ, hoặc để trống cả hai.');
    setBusy(true);
    const body = {
      code: f.code.trim() || (siteId ? '' : undefined),
      name: f.name.trim(),
      orgUnitId: f.orgUnitId,
      address: f.address.trim() || null,
      groupName: f.groupName.trim() || null,
      lat,
      lng,
      radiusM: Number(f.radiusM),
      plannedPosts: numOrNull(f.plannedPosts),
      plannedGuards: numOrNull(f.plannedGuards),
      isSingleGuard: f.isSingleGuard,
    };
    const error = siteId
      ? await sendJson('PATCH', `/api/sites/${siteId}`, { ...body, isActive: f.isActive })
      : await sendJson('POST', '/api/sites', {
          ...body,
          customerId,
          ...(customerBranchId ? { customerBranchId } : {}),
        });
    if (!error && siteId && parent !== parent0) {
      const moveErr = await sendJson('POST', '/api/customer-tree/move', moveBody('site', [siteId], parent));
      if (moveErr) {
        setBusy(false);
        return setErr(`Đã lưu thông tin nhưng chưa chuyển mục tiêu: ${moveErr}`);
      }
    }
    setBusy(false);
    if (error) return setErr(error);
    onSaved();
  }

  return (
    <Modal title={siteId ? 'Sửa mục tiêu' : 'Thêm mục tiêu'} onClose={onClose} wide>
      {loadErr ? <FormError text={loadErr} /> : null}
      {loaded ? (
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Mã mục tiêu"
            hint={
              siteId
                ? 'Đổi mã được, không ảnh hưởng chấm công, phân ca hay thẻ QR. Chữ không dấu, số, - _ .'
                : 'Để trống: hệ thống tự cấp mã dạng CN08-VTB-027-00001. Nếu nhập: chữ không dấu, số, - _ .'
            }
          >
            <input
              className="input"
              value={f.code}
              onChange={set('code')}
              maxLength={32}
              pattern="[A-Za-z0-9._\-]+"
              title="Chữ không dấu, số và dấu - _ ."
              required={!!siteId}
              placeholder={siteId ? undefined : 'Tự cấp'}
            />
          </Field>
          <Field label="Tên mục tiêu">
            <input className="input" value={f.name} onChange={set('name')} maxLength={191} required />
          </Field>
          <Field label="Chi nhánh Sao Vàng phụ trách">
            <BranchSelect
              value={f.orgUnitId}
              onChange={(v) => setF((x) => ({ ...x, orgUnitId: v }))}
              required
            />
          </Field>
          {siteId && parent ? (
            <ParentSelect
              kind="site"
              label="Thuộc chi nhánh / khách hàng (node cha)"
              value={parent}
              onChange={setParent}
            />
          ) : null}
          <Field label="Chi nhánh của khách (nhóm)" hint="Ví dụ: Tiền Giang. Để trống nếu không có.">
            <input className="input" value={f.groupName} onChange={set('groupName')} maxLength={191} />
          </Field>
          <Field label="Địa chỉ" full>
            <input className="input" value={f.address} onChange={set('address')} maxLength={255} />
          </Field>
          <SiteGeoPicker
            address={f.address}
            lat={numOrNull(f.lat)}
            lng={numOrNull(f.lng)}
            radiusM={Number(f.radiusM) || 150}
            onChange={(p) => setF((x) => ({ ...x, lat: String(p.lat), lng: String(p.lng) }))}
          />
          <Field label="Vĩ độ" hint="Ví dụ 10.776889">
            <input className="input" inputMode="decimal" value={f.lat} onChange={set('lat')} />
          </Field>
          <Field label="Kinh độ" hint="Ví dụ 106.700806">
            <input className="input" inputMode="decimal" value={f.lng} onChange={set('lng')} />
          </Field>
          <Field label="Bán kính chấm công (m)" hint="10–5000 m quanh tọa độ">
            <input
              className="input"
              type="number"
              min={10}
              max={5000}
              value={f.radiusM}
              onChange={set('radiusM')}
              required
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            {!canStaffing ? (
              <p className="col-span-2 text-xs text-muted">Định biên chỉ quản trị hệ thống được sửa.</p>
            ) : null}
            <Field label="Số vị trí (kế hoạch)">
              <input
                className="input"
                type="number"
                min={0}
                value={f.plannedPosts}
                onChange={set('plannedPosts')}
                disabled={!canStaffing}
              />
            </Field>
            <Field label="Số bảo vệ (kế hoạch)">
              <input
                className="input"
                type="number"
                min={0}
                value={f.plannedGuards}
                onChange={set('plannedGuards')}
                disabled={!canStaffing}
              />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-[14px] sm:col-span-2">
            <input
              type="checkbox"
              className="accent-brand-600"
              checked={f.isSingleGuard}
              onChange={(e) => setF((x) => ({ ...x, isSingleGuard: e.target.checked }))}
            />
            Chốt lẻ (1 bảo vệ, được chấm hộ từ xa)
          </label>
          {siteId ? (
            <label className="flex items-center gap-2 text-[14px] sm:col-span-2">
              <input
                type="checkbox"
                className="accent-brand-600"
                checked={f.isActive}
                onChange={(e) => setF((x) => ({ ...x, isActive: e.target.checked }))}
              />
              Đang hoạt động (bỏ chọn = ngừng, mục tiêu sẽ ẩn khỏi danh sách)
            </label>
          ) : null}
          <FormError text={err} />
          <FormActions busy={busy} onCancel={onClose} />
        </form>
      ) : loadErr ? null : (
        <p className="hud">Đang tải…</p>
      )}
    </Modal>
  );
}

/** Danh sách vị trí gác của một mục tiêu: thêm và đổi tên/thứ tự. */
export function PostsDialog({
  siteId,
  siteName,
  onClose,
}: {
  siteId: string;
  siteName: string;
  onClose: () => void;
}) {
  const { data, error, loading, reload } = useApi<PostRow[]>(`/api/sites/${siteId}/posts`);
  const [editId, setEditId] = useState<string | 'new' | null>(null);
  const [name, setName] = useState('');
  const [sort, setSort] = useState('0');
  const [err, setErr] = useState('');

  function open(p: PostRow | null) {
    setEditId(p ? p.id : 'new');
    setName(p?.name ?? '');
    setSort(String(p?.sort ?? (data?.length ?? 0) + 1));
    setErr('');
  }

  async function removePost(p: PostRow) {
    const fromContract = (p.contractQuantity ?? 0) > 0;
    const msg = fromContract
      ? `Vị trí "${p.name}" đang thuộc hợp đồng hiệu lực nên sẽ được tự tạo lại (không có định biên) khi mở lại danh sách. Muốn bỏ hẳn, hãy sửa dòng hợp đồng. Vẫn xóa?`
      : `Xóa vị trí "${p.name}"? Chỉ xóa được khi chưa có định biên, lịch ca hay chấm công.`;
    if (!window.confirm(msg)) return;
    const e2 = await sendJson('DELETE', `/api/posts/${p.id}`);
    if (e2) setErr(e2);
    else {
      setErr('');
      reload();
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const body = { name: name.trim(), sort: Number(sort) };
    const error =
      editId === 'new'
        ? await sendJson('POST', `/api/sites/${siteId}/posts`, body)
        : await sendJson('PATCH', `/api/posts/${editId}`, body);
    if (error) return setErr(error);
    setEditId(null);
    reload();
  }

  return (
    <Modal title={`Vị trí gác · ${siteName}`} onClose={onClose}>
      {error ? <FormError text={error} /> : null}
      {loading ? <p className="hud">Đang tải…</p> : null}
      <ul className="mb-3 text-[14px]">
        {(data ?? []).map((p) => (
          <li
            key={p.id}
            className="flex items-center gap-2 border-t border-[rgb(150_120_40/0.12)] py-2 first:border-0"
          >
            <span className="w-8 text-xs text-muted">{p.sort}</span>
            <span className="font-semibold">{p.name}</span>
            <button className="btn ml-auto !px-2 !py-1" onClick={() => open(p)} aria-label={`Sửa ${p.name}`}>
              <Pencil size={13} />
            </button>
            <button
              className="btn !px-2 !py-1"
              onClick={() => void removePost(p)}
              aria-label={`Xóa ${p.name}`}
            >
              <Trash2 size={13} />
            </button>
          </li>
        ))}
        {data && data.length === 0 ? <li className="py-3 text-muted">Chưa có vị trí gác nào.</li> : null}
      </ul>
      {editId ? (
        <form onSubmit={save} className="grid gap-3 sm:grid-cols-[1fr_100px]">
          <Field label="Tên vị trí">
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required
            />
          </Field>
          <Field label="Thứ tự">
            <input
              className="input"
              type="number"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              required
            />
          </Field>
          <FormError text={err} />
          <FormActions busy={false} onCancel={() => setEditId(null)} />
        </form>
      ) : (
        <>
          <FormError text={err} />
          <button className="btn btn-accent" onClick={() => open(null)}>
            <Plus size={15} /> Thêm vị trí
          </button>
        </>
      )}
    </Modal>
  );
}
