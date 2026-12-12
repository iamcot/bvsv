'use client';

import { useRef, useState } from 'react';
import {
  confirmFacePunch,
  getPosition,
  identifyFace,
  newKey,
  submitPunch,
  voidPunch,
  type FaceIdentify,
} from '../../lib/punch';
import { CameraCapture } from './camera-capture';
import { QrScanner } from './qr-scanner';

export type PunchSite = { id: string; name: string; isSingleGuard?: boolean };
export type PunchPerson = { employeeId: string; name: string; rosterEntryId?: string };
type Method = 'face' | 'qr' | 'manual' | 'remote';

/**
 * Chấm vào/ra: QR (quét thẻ + ảnh khuôn mặt + GPS), chọn tay (lý do + GPS), từ xa (chốt lẻ, ghi chú cuộc gọi).
 * Giờ chấm do máy chủ quyết định; mất mạng thì xếp hàng gửi lại.
 */
export function PunchSheet({
  site,
  person,
  kind: kind0,
  canRemote,
  onClose,
  onDone,
}: {
  site: PunchSite;
  person: PunchPerson | null;
  kind: 'in' | 'out';
  canRemote: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const key = useRef(newKey());
  const [kind, setKind] = useState(kind0);
  const [method, setMethod] = useState<Method>(person ? 'qr' : 'face');
  const [face, setFace] = useState<(FaceIdentify & { photoKey: string }) | null>(null);
  const [undo, setUndo] = useState<{ id: string; name: string } | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const methods: Method[] = person
    ? ['qr', 'manual', ...(canRemote && site.isSingleGuard ? (['remote'] as const) : [])]
    : ['face', 'qr'];
  const label = `${kind === 'in' ? 'Vào' : 'Ra'} · ${person?.name ?? token ?? 'thẻ QR'} · ${site.name}`;
  const noteOk = note.trim().length >= 5;
  const ready = method === 'face' ? false : method === 'qr' ? Boolean(token && photo) : noteOk;

  /** Chấm mặt trước: chụp xong gửi nhận diện, điểm cao thì máy chủ tự chấm luôn. */
  async function onFacePhoto(b: Blob | null) {
    setPhoto(b);
    setFace(null);
    setUndo(null);
    setMsg(null);
    if (!b) return;
    setBusy(true);
    try {
      key.current = newKey();
      const g = await getPosition();
      const r = await identifyFace(site.id, b, kind, key.current, g);
      setFace(r);
      if (r.autoPunched) {
        const c = r.candidates[0];
        const name = r.autoPunched.employee?.fullName ?? c?.fullName ?? '';
        setUndo({ id: r.autoPunched.id, name });
        onDone();
        // Cho vài giây để hoàn tác, sau đó đóng.
        window.setTimeout(() => setUndo((u) => (u?.id === r.autoPunched?.id ? null : u)), 8000);
      } else if (r.autoError)
        setMsg({ ok: false, text: `Nhận ra nhưng chưa tự chấm được: ${r.autoError.message}` });
    } catch (e) {
      setMsg({
        ok: false,
        text: e instanceof Error ? e.message : 'Không nhận diện được. Dùng quét thẻ hoặc chọn tay.',
      });
    }
    setBusy(false);
  }
  async function pickFace(employeeId: string) {
    if (!face) return;
    setBusy(true);
    const g = await getPosition();
    key.current = newKey();
    const r = await confirmFacePunch(site.id, employeeId, face.photoKey, kind, key.current, g);
    setBusy(false);
    if (r.status === 'ok') {
      onDone();
      onClose();
    } else setMsg({ ok: false, text: r.status === 'error' ? r.message : 'Không chấm được.' });
  }
  async function doUndo() {
    if (!undo) return;
    const ok = await voidPunch(undo.id);
    setUndo(null);
    setFace(null);
    setPhoto(null);
    setMsg(
      ok
        ? { ok: true, text: 'Đã hoàn tác lượt chấm.' }
        : { ok: false, text: 'Không hoàn tác được (ca đã khóa?).' },
    );
    onDone();
  }

  async function submit() {
    setBusy(true);
    setMsg(null);
    const body: Record<string, unknown> & { idempotencyKey: string } = {
      idempotencyKey: key.current,
      method,
      kind,
      siteId: site.id,
    };
    if (method === 'qr') body.qrToken = token;
    else body.employeeId = person!.employeeId;
    if (person?.rosterEntryId) body.rosterEntryId = person.rosterEntryId;
    if (method !== 'remote') {
      const g = await getPosition();
      if (g) Object.assign(body, g);
      else if (method === 'manual' || method === 'qr')
        setMsg({
          ok: false,
          text: 'Chưa lấy được vị trí GPS; nếu mục tiêu có tọa độ, lượt chấm sẽ bị từ chối.',
        });
    }
    if (method !== 'qr') body.note = note.trim();
    if (method === 'remote') body.callAt = new Date().toISOString();
    const r = await submitPunch(
      body as { idempotencyKey: string },
      label,
      method === 'qr' ? (photo ?? undefined) : undefined,
    );
    setBusy(false);
    if (r.status === 'ok') {
      onDone();
      onClose();
    } else if (r.status === 'queued') {
      setMsg({ ok: true, text: 'Đang mất mạng: lượt chấm đã lưu trên máy và sẽ tự gửi khi có mạng.' });
      onDone();
    } else setMsg({ ok: false, text: r.message });
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end bg-black/50 sm:items-center sm:justify-center"
      role="dialog"
      aria-modal
    >
      <div className="glass max-h-[92dvh] w-full max-w-[560px] space-y-3 overflow-y-auto rounded-t-xl p-4 sm:rounded-xl">
        <div className="flex items-start gap-2">
          <div>
            <h2 className="text-[15px] font-extrabold">{person ? person.name : 'Quét thẻ để chấm'}</h2>
            <p className="text-xs text-muted">{site.name}</p>
          </div>
          <button className="btn ml-auto !px-2.5" onClick={onClose} aria-label="Đóng">
            ✕
          </button>
        </div>

        <div className="flex gap-1.5">
          {(['in', 'out'] as const).map((k) => (
            <button
              key={k}
              onClick={() => setKind(k)}
              className={`flex-1 rounded-md border py-2 text-[13px] font-semibold ${kind === k ? 'seg-on' : 'border-[var(--c-line)]'}`}
            >
              {k === 'in' ? 'Chấm vào' : 'Chấm ra'}
            </button>
          ))}
        </div>

        {methods.length > 1 ? (
          <div className="flex gap-1.5">
            {methods.map((m) => (
              <button
                key={m}
                onClick={() => setMethod(m)}
                className={`flex-1 rounded-md border py-1.5 text-[12.5px] ${method === m ? 'border-brand-600 bg-brand-500/20 font-semibold' : 'border-[var(--c-line)]'}`}
              >
                {m === 'face'
                  ? 'Chấm mặt'
                  : m === 'qr'
                    ? 'Quét thẻ + ảnh'
                    : m === 'manual'
                      ? 'Chọn tay'
                      : 'Từ xa'}
              </button>
            ))}
          </div>
        ) : null}

        {method === 'face' ? (
          <div className="space-y-2">
            {!undo && !face?.candidates.length ? (
              <CameraCapture onCapture={(b) => void onFacePhoto(b)} />
            ) : null}
            {undo ? (
              <p className="note-warn flex items-center gap-2 rounded-md px-3 py-2 text-[13px]">
                <span>
                  Đã chấm {kind === 'in' ? 'vào' : 'ra'} cho <b>{undo.name}</b>.
                </span>
                <button className="btn ml-auto" onClick={() => void doUndo()}>
                  Hoàn tác
                </button>
              </p>
            ) : null}
            {face && !face.autoPunched && face.result !== 'none' ? (
              <div className="space-y-1.5">
                <p className="text-[13px]">
                  {face.result === 'match' ? 'Có vẻ là:' : 'Chưa chắc chắn, chọn đúng người:'}
                </p>
                {face.candidates.map((c) => (
                  <button
                    key={c.employeeId}
                    className="btn w-full justify-between"
                    disabled={busy}
                    onClick={() => void pickFace(c.employeeId)}
                  >
                    <span>{c.fullName}</span>
                    <span className="text-xs text-muted">{Math.round(c.score * 100)}%</span>
                  </button>
                ))}
              </div>
            ) : null}
            {face?.result === 'none' ? (
              <p className="note-bad rounded-md px-3 py-2 text-[13px]">
                {face.reason === 'no_face'
                  ? 'Không thấy khuôn mặt. Chụp lại chính diện, đủ sáng.'
                  : 'Không nhận ra ai trong mục tiêu này. Chụp lại hoặc chấm bằng quét thẻ / chọn tay.'}
              </p>
            ) : null}
            {face || undo ? (
              <button
                className="underline text-[13px]"
                onClick={() => {
                  setFace(null);
                  setUndo(null);
                  setPhoto(null);
                  setMsg(null);
                }}
              >
                Chụp người khác
              </button>
            ) : null}
          </div>
        ) : method === 'qr' ? (
          <>
            {!token ? (
              <QrScanner onToken={setToken} />
            ) : (
              <p className="text-[13px]">
                Đã quét thẻ: <b className="">{token}</b>{' '}
                <button className="underline" onClick={() => setToken(null)}>
                  quét lại
                </button>
              </p>
            )}
            {token ? <CameraCapture onCapture={setPhoto} /> : null}
          </>
        ) : (
          <label className="block text-[13px]">
            {method === 'manual'
              ? 'Lý do chấm tay (tối thiểu 5 ký tự, có giới hạn mỗi tháng)'
              : 'Ghi chú cuộc gọi nhận ca (tối thiểu 5 ký tự)'}
            <textarea
              className="input mt-1 min-h-20"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
            />
          </label>
        )}

        {msg ? (
          <p role="alert" className={`rounded-md px-3 py-2 text-[13px] ${msg.ok ? 'note-warn' : 'note-bad'}`}>
            {msg.text}
          </p>
        ) : null}
        {method === 'face' ? null : (
          <button
            className="btn btn-accent w-full !py-3"
            disabled={!ready || busy}
            onClick={() => void submit()}
          >
            {busy ? 'Đang gửi…' : kind === 'in' ? 'Xác nhận chấm vào' : 'Xác nhận chấm ra'}
          </button>
        )}
      </div>
    </div>
  );
}
