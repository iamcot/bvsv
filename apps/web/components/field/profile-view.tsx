'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/auth';
import { readError, useApi } from '../../lib/use-api';
import { bumpPhoto, photoVer } from './avatar';
import { CameraCapture } from './camera-capture';

type Emp = {
  code: string;
  fullName: string;
  phone: string | null;
  dob: string | null;
  gender: string | null;
  title: string | null;
  orgUnit?: { name: string };
  assignments?: { site: { name: string } }[];
};

/** Hồ sơ nhanh để nhận diện: ảnh lớn (≥ nửa chiều cao màn hình), tên, chức danh, đơn vị, điện thoại. */
export function ProfileView({
  siteId,
  employeeId,
  name,
  hasPhoto: hadPhoto,
  canEdit = false,
  onChanged,
}: {
  siteId: string;
  employeeId: string;
  name: string;
  hasPhoto: boolean;
  /** Cho cán bộ chụp/cập nhật ảnh hồ sơ cho người này. */
  canEdit?: boolean;
  onChanged?: () => void;
}) {
  const emp = useApi<Emp>(`/api/employees/${employeeId}`);
  const [url, setUrl] = useState<string | null>(null);
  const [hasPhoto, setHasPhoto] = useState(hadPhoto);
  const [ver, setVer] = useState(photoVer(employeeId));
  const [editing, setEditing] = useState(false);
  const [shot, setShot] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function save() {
    if (!shot) return;
    setBusy(true);
    setErr('');
    try {
      const res = await apiFetch(`/api/attendance/sites/${siteId}/photos/${employeeId}`, {
        method: 'POST',
        headers: { 'content-type': shot.type || 'image/jpeg' },
        body: shot,
      });
      if (!res.ok) setErr(await readError(res));
      else {
        bumpPhoto(employeeId);
        setVer(photoVer(employeeId));
        setHasPhoto(true);
        setEditing(false);
        setShot(null);
        onChanged?.();
      }
    } catch {
      setErr('Không kết nối được máy chủ. Cập nhật ảnh cần có mạng.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!hasPhoto) return;
    let obj: string | null = null;
    let alive = true;
    void apiFetch(`/api/attendance/sites/${siteId}/photos/${employeeId}?v=${ver}`)
      .then(async (r) => {
        if (!r.ok || !alive) return;
        obj = URL.createObjectURL(await r.blob());
        setUrl(obj);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (obj) URL.revokeObjectURL(obj);
    };
  }, [siteId, employeeId, hasPhoto, ver]);

  const e = emp.data;
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return (
    <div className="space-y-3">
      {editing ? (
        <div className="space-y-2">
          <CameraCapture onCapture={setShot} facing="environment" />
          <p className="text-xs text-muted">Chụp rõ mặt, chính diện, đủ sáng. Ảnh thay ảnh hồ sơ cũ.</p>
          <div className="flex gap-2">
            <button className="btn" onClick={() => setEditing(false)} disabled={busy}>
              Hủy
            </button>
            <button className="btn btn-accent flex-1" disabled={!shot || busy} onClick={() => void save()}>
              {busy ? 'Đang lưu…' : 'Lưu ảnh hồ sơ'}
            </button>
          </div>
          {err ? <p className="text-xs text-red-700">{err}</p> : null}
        </div>
      ) : null}
      <div
        className={`flex h-[55dvh] w-full items-center justify-center overflow-hidden rounded-lg bg-brand-500/15 ${editing ? 'hidden' : ''}`}
      >
        {url ? (
          <img src={url} alt={name} className="h-full w-full object-contain" />
        ) : (
          <div className="text-center text-muted">
            <div className="text-[96px] leading-none font-extrabold text-ink/60">{initials}</div>
            <p className="mt-3 text-[13px]">Chưa có ảnh hồ sơ</p>
          </div>
        )}
      </div>
      {canEdit && !editing ? (
        <button className="btn w-full" onClick={() => setEditing(true)}>
          {hasPhoto ? 'Chụp lại ảnh hồ sơ' : 'Chụp ảnh hồ sơ'}
        </button>
      ) : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
        <dt className="text-muted">Họ tên</dt>
        <dd className="font-semibold">{name}</dd>
        {e?.title ? (
          <>
            <dt className="text-muted">Chức danh</dt>
            <dd>{e.title}</dd>
          </>
        ) : null}
        {e?.code ? (
          <>
            <dt className="text-muted">Mã</dt>
            <dd className="font-mono">{e.code}</dd>
          </>
        ) : null}
        {e?.dob ? (
          <>
            <dt className="text-muted">Năm sinh</dt>
            <dd>{e.dob.slice(0, 4)}</dd>
          </>
        ) : null}
        {e?.orgUnit ? (
          <>
            <dt className="text-muted">Đơn vị</dt>
            <dd>{e.orgUnit.name}</dd>
          </>
        ) : null}
        {e?.assignments?.length ? (
          <>
            <dt className="text-muted">Biên chế</dt>
            <dd>{e.assignments.map((x) => x.site.name).join(', ')}</dd>
          </>
        ) : null}
        {e?.phone ? (
          <>
            <dt className="text-muted">Điện thoại</dt>
            <dd>
              <a className="underline" href={`tel:${e.phone}`}>
                {e.phone}
              </a>
            </dd>
          </>
        ) : null}
      </dl>
      {emp.error ? <p className="text-xs text-muted">Không tải được hồ sơ chi tiết: {emp.error}</p> : null}
    </div>
  );
}
