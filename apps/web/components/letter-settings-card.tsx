'use client';

import { useEffect, useState } from 'react';
import type { DispatchLetterSettings } from '@bvsv/shared';
import { apiFetch, apiUpload } from '../lib/auth';
import { UploadProgress } from './upload-progress';
import { readError, sendJson, useApi } from '../lib/use-api';

type Form = Omit<DispatchLetterSettings, 'logoKey' | 'basis'> & { basis: string };
const FIELDS: [keyof Omit<Form, 'basis'>, string, string?][] = [
  ['companyName', 'Tên công ty (thân lệnh và khối ký)'],
  ['place', 'Địa danh dòng ngày tháng', 'vd. TP. Hồ Chí Minh, Hà Nội'],
  ['website', 'Dòng dưới logo'],
];

/** Cấu hình tiêu đề, căn cứ và logo của lệnh điều động (không in người ký: ký tay, đóng dấu). */
export function LetterSettingsCard() {
  const q = useApi<DispatchLetterSettings>('/api/dispatches/letter-settings');
  const [f, setF] = useState<Form | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [logo, setLogo] = useState<string | null>(null);

  useEffect(() => {
    if (!q.data) return;
    const { logoKey: _k, basis, ...rest } = q.data;
    setF({ ...rest, basis: basis.join('\n') });
  }, [q.data]);
  useEffect(() => {
    if (!q.data?.logoKey) return setLogo(null);
    let made: string | null = null;
    void apiFetch('/api/dispatches/letter-settings/logo')
      .then(async (r) => (r.ok ? URL.createObjectURL(await r.blob()) : null))
      .then((u) => {
        made = u;
        setLogo(u);
      })
      .catch(() => undefined);
    return () => {
      if (made) URL.revokeObjectURL(made);
    };
  }, [q.data?.logoKey]);

  async function save() {
    if (!f) return;
    const e = await sendJson('PUT', '/api/dispatches/letter-settings', {
      ...f,
      basis: f.basis
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setErr(e ?? '');
    setOk(e ? '' : 'Đã lưu.');
    if (!e) q.reload();
  }
  async function upload(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(jpeg|png)$/.test(file.type)) return setErr('Chỉ nhận ảnh JPG hoặc PNG.');
    setProgress(0);
    const res = await apiUpload('/api/dispatches/letter-settings/logo', file, {
      headers: { 'content-type': file.type },
      onProgress: setProgress,
    }).catch((e: unknown) => (e instanceof Error ? e.message : null));
    setProgress(null);
    if (typeof res === 'string' || res === null) return setErr(res ?? 'Không kết nối được máy chủ.');
    setErr(res.ok ? '' : await readError(res));
    if (res.ok) q.reload();
  }
  async function removeLogo() {
    const e = await sendJson('DELETE', '/api/dispatches/letter-settings/logo');
    setErr(e ?? '');
    if (!e) q.reload();
  }

  if (q.error) return <p className="text-[14px] text-red-700">{q.error}</p>;
  if (!f) return <p className="hud">Đang tải…</p>;
  return (
    <div className="glass max-w-xl space-y-3 p-4 lg:p-5 text-[14px]">
      {FIELDS.map(([k, label, hint]) => (
        <label key={k} className="block">
          {label}
          <input
            className="input mt-1"
            value={f[k]}
            maxLength={200}
            onChange={(e) => {
              setOk('');
              setF({ ...f, [k]: e.target.value });
            }}
          />
          {hint ? <span className="text-xs text-muted">{hint}</span> : null}
        </label>
      ))}
      <label className="block">
        Các dòng căn cứ (mỗi dòng một căn cứ)
        <textarea
          className="input mt-1 min-h-[72px]"
          value={f.basis}
          onChange={(e) => {
            setOk('');
            setF({ ...f, basis: e.target.value });
          }}
        />
      </label>
      <div className="flex items-center gap-3">
        <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-md border border-dashed border-[var(--c-line)] bg-white text-xs text-muted">
          <img src={logo ?? '/logo.png'} alt="Logo" className="h-full w-full object-contain" />
        </div>
        <label className="btn">
          Đổi logo
          <input
            type="file"
            accept="image/png,image/jpeg"
            className="hidden"
            onChange={(e) => {
              void upload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        <UploadProgress fraction={progress} label="Đang tải logo" />
        {logo ? (
          <button type="button" className="btn" onClick={() => void removeLogo()}>
            Dùng logo mặc định
          </button>
        ) : null}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" className="btn btn-accent" onClick={() => void save()}>
          Lưu mẫu lệnh
        </button>
        {ok ? <span className="text-emerald-700">{ok}</span> : null}
      </div>
      {err ? (
        <p role="alert" className="text-red-700">
          {err}
        </p>
      ) : null}
    </div>
  );
}
