'use client';

import { useRef, useState } from 'react';
import { apiFetch } from '../../lib/auth';
import {
  checkGeo,
  hm,
  METHOD_LABEL,
  QR_ENABLED,
  STATUS_LABEL,
  statusOf,
  type BoardPerson,
  type BoardShift,
  type BoardSite,
  type PunchMethod,
} from '../../lib/field-board';
import { getPosition, newKey, submitPunch, type Geo } from '../../lib/punch';
import { readError } from '../../lib/use-api';
import { useAuth } from '../auth-provider';
import { Select } from '../select';
import { EmployeePicker, type EmployeeOption } from '../employee-picker';
import { Avatar } from './avatar';
import { CameraCapture } from './camera-capture';
import { FaceSetup } from './face-setup';
import { ProfileView } from './profile-view';
import { QrScanner } from './qr-scanner';

type View = 'menu' | 'punch' | 'absence' | 'swap' | 'profile' | 'face';

/**
 * Popup khi bấm vào một nhân viên trên lưới trực ca: Chấm công / Nghỉ / Đổi ca.
 * Chấm công theo phương thức cán bộ đã chọn ở đầu trang (thủ công lưu luôn; khuôn mặt chụp ảnh; QR quét thẻ + ảnh).
 */
export function PersonSheet({
  site,
  shift,
  person,
  postName,
  method: method0,
  geo,
  onClose,
  onDone,
}: {
  site: BoardSite;
  shift: BoardShift;
  person: BoardPerson;
  postName: string | null;
  method: PunchMethod;
  geo: Geo | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const key = useRef(newKey());
  const { can } = useAuth();
  const [method, setMethod] = useState<PunchMethod>(method0);
  const status = statusOf(person);
  const kind: 'in' | 'out' | null = person.state === 'not_in' ? 'in' : person.state === 'in' ? 'out' : null;
  const windowOpen =
    kind === 'in' ? (person.canCheckIn ?? shift.canCheckIn) : kind === 'out' ? shift.canCheckOut : false;
  const canPunch = Boolean(kind) && windowOpen && !shift.locked && status !== 'swapped';
  const canChangePlan = person.state === 'not_in' && !shift.locked && status !== 'swapped';

  const [view, setView] = useState<View>('menu');
  const [token, setToken] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [note, setNote] = useState('');
  const [leaveKind, setLeaveKind] = useState<'leave' | 'sick' | 'unpaid' | 'training' | 'absent'>('leave');
  const [repl, setRepl] = useState<EmployeeOption | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const g = checkGeo(site, geo);
  // Chấm vào người chưa có vị trí gác (thường là người điều động tới): chọn vị trí, mặc định vị trí đang thiếu.
  const realPosts = shift.posts.filter((p) => p.postId !== null);
  const needPost = kind === 'in' && !person.postId && realPosts.length > 0;
  const [postId, setPostId] = useState<string>(
    () => (realPosts.find((p) => p.gap) ?? (realPosts.length === 1 ? realPosts[0] : undefined))?.postId ?? '',
  );
  const canRelease = person.source === 'dispatch' && person.state === 'not_in' && !shift.locked;

  async function punch() {
    if (!kind) return;
    setBusy(true);
    setMsg(null);
    const body: Record<string, unknown> & { idempotencyKey: string } = {
      idempotencyKey: key.current,
      method,
      kind,
      siteId: site.id,
      employeeId: person.employeeId,
      rosterEntryId: person.rosterEntryId,
    };
    if (needPost && postId) body.postId = postId;
    if (method === 'qr') body.qrToken = token;
    if (method !== 'remote') {
      const pos = (await getPosition()) ?? geo;
      if (pos) Object.assign(body, pos);
    } else {
      body.note = note.trim();
      body.callAt = new Date().toISOString();
    }
    const label = `${kind === 'in' ? 'Vào' : 'Ra'} · ${person.fullName} · ${site.name}`;
    const r = await submitPunch(
      body,
      label,
      method === 'qr' || method === 'face' ? (photo ?? undefined) : undefined,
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

  async function call(path: string, init: RequestInit) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiFetch(path, init);
      if (!res.ok) setMsg({ ok: false, text: await readError(res) });
      else {
        onDone();
        onClose();
      }
    } catch {
      setMsg({ ok: false, text: 'Không kết nối được máy chủ. Báo nghỉ/đổi ca cần có mạng.' });
    } finally {
      setBusy(false);
    }
  }
  // Hoàn tác chấm nhầm: thêm sự kiện `void` (lượt gốc giữ nguyên), chỉ được trước khi khóa công.
  const undoId = person.state === 'out' ? person.outEventId : person.state === 'in' ? person.inEventId : null;
  const undoLabel = person.state === 'out' ? 'Hoàn tác chấm ra' : 'Hoàn tác chấm vào';
  const canUndo = Boolean(undoId) && !shift.locked;
  const json = (body: unknown): RequestInit => ({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  const punchReady =
    method === 'manual'
      ? true
      : method === 'face'
        ? Boolean(photo)
        : method === 'qr'
          ? Boolean(token && photo)
          : note.trim().length >= 5;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end bg-black/50 sm:items-center sm:justify-center"
      role="dialog"
      aria-modal
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="glass max-h-[92dvh] w-full max-w-[520px] space-y-3 overflow-y-auto rounded-t-xl p-4 sm:rounded-xl">
        <div className="flex items-center gap-3">
          <Avatar
            siteId={site.id}
            employeeId={person.employeeId}
            name={person.fullName}
            hasPhoto={person.hasPhoto}
            size={52}
          />
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-extrabold">{person.fullName}</h2>
            <p className="text-xs text-muted">
              {person.arrival ? 'Điều động tới · ' : ''}
              {shift.shift.name} {shift.shift.startTime}–{shift.shift.endTime}
              {postName ? ` · ${postName}` : ''}
            </p>
            <p className="text-xs">
              {STATUS_LABEL[status]}
              {person.inAt ? ` · vào ${hm(person.inAt)}` : ''}
              {person.outAt ? ` · ra ${hm(person.outAt)}` : ''}
              {person.absenceNote ? ` · ${person.absenceNote}` : ''}
            </p>
            {person.outOfRangeM !== null ? (
              <p className="text-xs text-amber-700">
                ⚠ Chấm ngoài bán kính, cách mục tiêu {person.outOfRangeM} m
              </p>
            ) : null}
          </div>
          <button className="btn ml-auto shrink-0 !px-2.5" onClick={onClose} aria-label="Đóng">
            ✕
          </button>
        </div>

        {view === 'menu' ? (
          <div className="grid gap-2">
            {needPost && canPunch ? (
              <label className="block text-[13px]">
                Vị trí gác cho người này
                <Select className="input mt-1" value={postId} onChange={(e) => setPostId(e.target.value)}>
                  <option value="">Chưa gán vị trí</option>
                  {realPosts.map((p) => (
                    <option key={p.postId} value={p.postId!}>
                      {p.name} ({p.checkedIn}/{p.required ?? '–'}
                      {p.gap ? `, thiếu ${p.gap}` : ''})
                    </option>
                  ))}
                </Select>
              </label>
            ) : null}
            {canPunch ? (
              <button
                className="btn btn-accent w-full !py-3"
                disabled={busy}
                onClick={() => (method === 'manual' ? void punch() : setView('punch'))}
              >
                {busy ? 'Đang gửi…' : kind === 'out' ? 'Chấm ra' : 'Chấm vào'}
              </button>
            ) : null}
            {(() => {
              // Chấm mặt đã có nút giữa thanh tab (nhận diện tự động) nên không lặp lại ở đây.
              const extra = [
                ...(QR_ENABLED ? ['qr'] : []),
                ...(site.isSingleGuard && can('attendance.remote') ? ['remote'] : []),
              ] as PunchMethod[];
              return canPunch && extra.length ? (
                <div className="grid grid-cols-2 gap-2">
                  {extra.map((m) => (
                    <button
                      key={m}
                      className="btn"
                      onClick={() => {
                        setMethod(m);
                        setView('punch');
                      }}
                    >
                      {kind === 'out' ? 'Ra' : 'Vào'} bằng {m === 'qr' ? 'QR' : METHOD_LABEL[m].toLowerCase()}
                    </button>
                  ))}
                </div>
              ) : null;
            })()}
            {canUndo ? (
              <button
                className="btn w-full !border-red-400 !text-red-700"
                disabled={busy}
                onClick={() => {
                  if (!undoId) return;
                  void call(`/api/attendance/events/${undoId}/void`, json({ reason: 'Chấm nhầm' }));
                }}
              >
                {undoLabel} (chấm nhầm)
              </button>
            ) : null}
            {!canPunch && status !== 'swapped' ? (
              <p className="text-xs text-muted">
                {shift.locked
                  ? 'Ca đã khóa công; sửa bằng đơn giải trình.'
                  : !kind
                    ? 'Đã chấm đủ vào và ra.'
                    : 'Chưa tới hoặc đã quá khung giờ chấm của ca.'}
              </p>
            ) : null}
            {canPunch && method !== 'remote' && g.kind === 'far' ? (
              <GeoWarn distance={g.distance} radius={g.radius} />
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <button className="btn" onClick={() => setView('profile')}>
                Xem hồ sơ
              </button>
              <button className="btn" onClick={() => setView('face')}>
                Khuôn mặt
              </button>
            </div>
            {canRelease ? (
              <button
                className="btn w-full"
                disabled={busy}
                onClick={() =>
                  window.confirm(`Trả ${person.fullName} về (hủy lệnh điều động tới ca này)?`) &&
                  void call(`/api/attendance/roster/${person.rosterEntryId}/release`, json({}))
                }
              >
                Trả về (điều động dư)
              </button>
            ) : null}
            {canChangePlan && person.source !== 'dispatch' ? (
              <div className="grid grid-cols-2 gap-2">
                {person.absence && person.absence !== 'swapped' ? (
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() =>
                      void call(`/api/attendance/roster/${person.rosterEntryId}/absence`, {
                        method: 'DELETE',
                      })
                    }
                  >
                    Bỏ báo nghỉ
                  </button>
                ) : (
                  <button className="btn" onClick={() => setView('absence')}>
                    Báo nghỉ
                  </button>
                )}
                <button className="btn" onClick={() => setView('swap')}>
                  Đổi ca
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {view === 'face' ? (
          <FaceSetup
            siteId={site.id}
            employeeId={person.employeeId}
            name={person.fullName}
            hasPhoto={person.hasPhoto}
            onChanged={onDone}
            onBack={() => setView('menu')}
          />
        ) : null}

        {view === 'profile' ? (
          <div className="space-y-3">
            <ProfileView
              siteId={site.id}
              employeeId={person.employeeId}
              name={person.fullName}
              hasPhoto={person.hasPhoto}
              canEdit
              onChanged={onDone}
            />
            <button className="btn w-full" onClick={() => setView('menu')}>
              Quay lại
            </button>
          </div>
        ) : null}

        {view === 'punch' ? (
          <div className="space-y-3">
            {method !== 'remote' && g.kind === 'far' ? (
              <GeoWarn distance={g.distance} radius={g.radius} />
            ) : null}
            {method === 'qr' ? (
              !token ? (
                <QrScanner onToken={setToken} />
              ) : (
                <p className="text-[13px]">
                  Đã quét thẻ: <b className="">{token}</b>{' '}
                  <button className="underline" onClick={() => setToken(null)}>
                    quét lại
                  </button>
                </p>
              )
            ) : null}
            {method === 'face' || (method === 'qr' && token) ? <CameraCapture onCapture={setPhoto} /> : null}
            {method === 'remote' ? (
              <label className="block text-[13px]">
                Ghi chú cuộc gọi nhận ca (tối thiểu 5 ký tự)
                <textarea
                  className="input mt-1 min-h-20"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={500}
                />
              </label>
            ) : null}
            <div className="flex gap-2">
              <button
                className="btn"
                onClick={() => {
                  setMethod('manual');
                  setView('menu');
                }}
              >
                Quay lại
              </button>
              <button
                className="btn btn-accent flex-1 !py-3"
                disabled={!punchReady || busy}
                onClick={() => void punch()}
              >
                {busy ? 'Đang gửi…' : kind === 'out' ? 'Xác nhận chấm ra' : 'Xác nhận chấm vào'}
              </button>
            </div>
          </div>
        ) : null}

        {view === 'absence' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {(['leave', 'sick', 'unpaid', 'training', 'absent'] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => setLeaveKind(k)}
                  className={`min-w-[30%] flex-1 rounded-md border py-2 text-[13px] font-semibold ${leaveKind === k ? 'seg-on' : 'border-[var(--c-line)]'}`}
                >
                  {
                    {
                      leave: 'Nghỉ phép',
                      sick: 'Nghỉ ốm',
                      unpaid: 'Nghỉ không lương',
                      training: 'Đào tạo',
                      absent: 'Nghỉ không phép',
                    }[k]
                  }
                </button>
              ))}
            </div>
            <label className="block text-[13px]">
              Ghi chú (không bắt buộc)
              <input
                className="input mt-1"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={200}
              />
            </label>
            <div className="flex gap-2">
              <button className="btn" onClick={() => setView('menu')}>
                Quay lại
              </button>
              <button
                className="btn btn-accent flex-1"
                disabled={busy}
                onClick={() =>
                  void call(
                    `/api/attendance/roster/${person.rosterEntryId}/absence`,
                    json({ kind: leaveKind, note: note.trim() || undefined }),
                  )
                }
              >
                {busy ? 'Đang lưu…' : 'Lưu báo nghỉ'}
              </button>
            </div>
          </div>
        ) : null}

        {view === 'swap' ? (
          <div className="space-y-3">
            <EmployeePicker value={repl} onChange={setRepl} label="Người trực thay" />
            <label className="block text-[13px]">
              Ghi chú (không bắt buộc)
              <input
                className="input mt-1"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={200}
              />
            </label>
            <div className="flex gap-2">
              <button className="btn" onClick={() => setView('menu')}>
                Quay lại
              </button>
              <button
                className="btn btn-accent flex-1"
                disabled={!repl || busy}
                onClick={() =>
                  void call(
                    `/api/attendance/roster/${person.rosterEntryId}/swap`,
                    json({ employeeId: repl!.id, note: note.trim() || undefined }),
                  )
                }
              >
                {busy ? 'Đang lưu…' : 'Xác nhận đổi ca'}
              </button>
            </div>
          </div>
        ) : null}

        {msg ? (
          <p role="alert" className={`rounded-md px-3 py-2 text-[13px] ${msg.ok ? 'note-warn' : 'note-bad'}`}>
            {msg.text}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function GeoWarn({ distance, radius }: { distance: number; radius: number }) {
  return (
    <p className="rounded-md bg-amber-100 px-3 py-2 text-[13px] text-amber-900">
      Bạn đang cách mục tiêu khoảng <b>{distance} m</b> (cho phép {radius} m). Lượt chấm vẫn được ghi nhưng sẽ
      gắn cờ ngoài bán kính và báo cho quản lý.
    </p>
  );
}
