'use client';

import { useState } from 'react';
import { apiFetch } from '../../lib/auth';
import { readError, useApi } from '../../lib/use-api';
import { bumpPhoto } from './avatar';
import { FaceEnrollScan } from './face-enroll-scan';
import { PortraitCapture } from './portrait-capture';

type Status = {
  available: boolean;
  status: 'none' | 'enrolled' | 'disabled';
  samples: { id: string; quality: number | null; createdAt: string }[];
  max: number;
  thresholds: { accept: number; gray: number };
  /** `guided` = quét 5 góc bằng vòng tròn; `photo` = chụp ảnh 3x4. Admin chọn ở Cấu hình. */
  enrollMode?: 'photo' | 'guided';
};
type TestResult = {
  score: number | null;
  verdict: 'match' | 'gray' | 'mismatch' | null;
  enrolled: boolean;
  top: { employeeId: string; fullName: string; score: number; verdict: string }[];
  thresholds: { accept: number; gray: number };
};

const VERDICT = {
  match: { text: 'Khớp', cls: 'text-emerald-700' },
  gray: { text: 'Gần giống, cần cán bộ xác nhận', cls: 'text-amber-700' },
  mismatch: { text: 'Không khớp', cls: 'text-red-700' },
} as const;

/** Cài đặt nhận diện khuôn mặt của một nhân viên: đăng ký ảnh 3x4, bật/tắt, xóa, thử nhận diện. */
export function FaceSetup({
  siteId,
  employeeId,
  name,
  hasPhoto,
  onChanged,
  onBack,
}: {
  siteId: string;
  employeeId: string;
  name: string;
  hasPhoto: boolean;
  onChanged?: () => void;
  onBack: () => void;
}) {
  const base = `/api/attendance/sites/${siteId}/faces/${employeeId}`;
  const st = useApi<Status>(base);
  // Bấm Đăng ký khuôn mặt là mở thẳng chế độ đang cấu hình (quét góc hoặc chụp 3x4), không qua màn trạng thái.
  const [mode, setMode] = useState<'view' | 'enroll' | 'test'>('enroll');
  const [asProfile, setAsProfile] = useState(!hasPhoto);
  const [noScan, setNoScan] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [result, setResult] = useState<TestResult | null>(null);
  const s = st.data;

  async function send(path: string, init: RequestInit, okText: string): Promise<Response | null> {
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiFetch(path, init);
      if (!res.ok) {
        setMsg({ ok: false, text: await readError(res) });
        return null;
      }
      setMsg({ ok: true, text: okText });
      return res;
    } catch {
      setMsg({ ok: false, text: 'Không kết nối được máy chủ. Cần có mạng.' });
      return null;
    } finally {
      setBusy(false);
    }
  }
  const post = (body: unknown): RequestInit => ({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  async function enroll(blob: Blob) {
    const res = await send(
      `${base}${asProfile ? '?profile=1' : ''}`,
      { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob },
      'Đã lưu ảnh khuôn mặt.',
    );
    if (res) {
      setMode('view');
      if (asProfile) bumpPhoto(employeeId);
      st.reload?.();
      onChanged?.();
    }
  }
  async function test(blob: Blob) {
    setResult(null);
    const res = await send(
      `${base}/test`,
      { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob },
      'Đã nhận diện xong.',
    );
    if (res) {
      setResult((await res.json()) as TestResult);
      setMode('view');
    }
  }

  const guided = s?.enrollMode === 'guided' && !noScan;
  // Đã đủ ảnh mẫu thì không mở chế độ đăng ký, hiện màn quản lý.
  const full = s ? s.samples.length >= s.max : false;
  if (mode === 'enroll' && full) queueMicrotask(() => setMode('view'));
  if (mode === 'enroll' && st.loading && !s)
    return <p className="py-6 text-center text-[13px] text-muted">Đang mở chế độ đăng ký…</p>;
  if (mode === 'enroll' && guided)
    return (
      <div className="space-y-2">
        <h3 className="text-[13px] font-bold">Quét khuôn mặt: {name}</h3>
        <FaceEnrollScan
          have={s?.samples.length ?? 0}
          max={s?.max ?? 5}
          slots={(s?.max ?? 5) - (s?.samples.length ?? 0)}
          upload={async (blob, angle) => {
            const res = await apiFetch(
              `${base}?angle=${angle}${asProfile && angle === 'front' ? '&profile=1' : ''}`,
              {
                method: 'POST',
                headers: { 'content-type': 'image/jpeg' },
                body: blob,
              },
            );
            return res.ok ? null : await readError(res);
          }}
          onDone={(n) => {
            setMode('view');
            setMsg({ ok: true, text: `Đã lưu ${n} ảnh khuôn mặt.` });
            if (asProfile) bumpPhoto(employeeId);
            st.reload?.();
            onChanged?.();
          }}
          onCancel={() => {
            setMode('view');
            st.reload?.();
            onChanged?.();
          }}
          onUnsupported={(why) => {
            setNoScan(why);
            setMsg({
              ok: false,
              text: `Không quét được góc mặt trên máy này (${why}). Chuyển sang chụp ảnh 3x4.`,
            });
          }}
        />
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={asProfile} onChange={(e) => setAsProfile(e.target.checked)} />
          Dùng ảnh nhìn thẳng làm ảnh hồ sơ
        </label>
      </div>
    );
  if (mode !== 'view')
    return (
      <div className="space-y-2">
        <h3 className="text-[13px] font-bold">
          {mode === 'enroll' ? `Chụp ảnh khuôn mặt: ${name}` : `Thử nhận diện: ${name}`}
        </h3>
        <PortraitCapture
          doneLabel={busy ? 'Đang xử lý…' : mode === 'enroll' ? 'Lưu ảnh' : 'Nhận diện'}
          onDone={(b) => void (mode === 'enroll' ? enroll(b) : test(b))}
          onCancel={() => setMode('view')}
        />
        {mode === 'enroll' ? (
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={asProfile} onChange={(e) => setAsProfile(e.target.checked)} />
            Dùng ảnh này làm ảnh hồ sơ
          </label>
        ) : null}
        {msg && !msg.ok ? <p className="text-xs text-red-700">{msg.text}</p> : null}
      </div>
    );

  const n = s?.samples.length ?? 0;
  return (
    <div className="space-y-3">
      <div className="rounded-md border border-[var(--c-line)] p-3 text-[13px]">
        {st.loading && !s ? <p>Đang tải…</p> : null}
        {st.error ? <p className="text-red-700">{st.error}</p> : null}
        {s ? (
          <>
            <p>
              Trạng thái:{' '}
              <b>
                {s.status === 'enrolled' ? 'Đang bật' : s.status === 'disabled' ? 'Đã tắt' : 'Chưa đăng ký'}
              </b>{' '}
              · {n}/{s.max} ảnh mẫu
            </p>
            {!s.available ? (
              <p className="mt-1 text-xs text-amber-700">
                Dịch vụ nhận diện chưa chạy trên máy chủ. Chưa thể đăng ký hoặc thử.
              </p>
            ) : null}
            {n === 0 ? (
              <p className="mt-1 text-xs text-muted">
                Chụp 2–3 ảnh chính diện (nên có 1 ảnh đội mũ/đêm) để nhận diện ổn định hơn.
              </p>
            ) : null}
          </>
        ) : null}
      </div>

      <div className="grid gap-2">
        <button
          className="btn btn-accent w-full !py-3"
          disabled={busy || !s || n >= (s?.max ?? 5)}
          onClick={() => {
            setMsg(null);
            setMode('enroll');
          }}
        >
          {guided
            ? 'Quét khuôn mặt (quay mặt các góc)'
            : n === 0
              ? 'Đăng ký khuôn mặt (chụp ảnh 3x4)'
              : 'Thêm ảnh khuôn mặt'}
        </button>
        {n > 0 ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              className="btn"
              disabled={busy}
              onClick={() => {
                setMsg(null);
                setResult(null);
                setMode('test');
              }}
            >
              Thử nhận diện
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() =>
                void send(
                  `${base}/enabled`,
                  post({ enabled: s?.status !== 'enrolled' }),
                  s?.status === 'enrolled' ? 'Đã tắt nhận diện.' : 'Đã bật nhận diện.',
                ).then((r) => {
                  if (r) {
                    st.reload?.();
                    onChanged?.();
                  }
                })
              }
            >
              {s?.status === 'enrolled' ? 'Tắt nhận diện' : 'Bật nhận diện'}
            </button>
          </div>
        ) : null}
        {n > 0 ? (
          <button
            className="btn w-full !border-red-400 !text-red-700"
            disabled={busy}
            onClick={() =>
              window.confirm(`Xóa toàn bộ ảnh khuôn mặt của ${name}?`) &&
              void send(base, { method: 'DELETE' }, 'Đã xóa ảnh khuôn mặt.').then((r) => {
                if (r) {
                  st.reload?.();
                  onChanged?.();
                }
              })
            }
          >
            Xóa ảnh khuôn mặt
          </button>
        ) : null}
      </div>

      {result ? (
        <div className="rounded-md border border-[var(--c-line)] p-3 text-[13px]">
          {result.enrolled && result.verdict && result.score !== null ? (
            <p>
              Kết quả: <b className={VERDICT[result.verdict].cls}>{VERDICT[result.verdict].text}</b> · điểm{' '}
              <b>{result.score.toFixed(2)}</b>{' '}
              <span className="text-xs text-muted">
                (khớp từ {result.thresholds.accept}, gần giống từ {result.thresholds.gray})
              </span>
            </p>
          ) : (
            <p className="text-amber-700">Người này chưa bật nhận diện hoặc chưa có ảnh mẫu.</p>
          )}
          {result.top.length ? (
            <div className="mt-2">
              <p className="text-xs text-muted">Người giống nhất trong mục tiêu:</p>
              <ul className="mt-1 space-y-0.5">
                {result.top.map((t) => (
                  <li key={t.employeeId} className={t.employeeId === employeeId ? 'font-bold' : ''}>
                    {t.fullName} · {t.score.toFixed(2)}
                    {t.employeeId === employeeId ? ' (người này)' : ''}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {msg ? <p className={`text-xs ${msg.ok ? 'text-emerald-700' : 'text-red-700'}`}>{msg.text}</p> : null}
      <button className="btn w-full" onClick={onBack}>
        Quay lại
      </button>
    </div>
  );
}
