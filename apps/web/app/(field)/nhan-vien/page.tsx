'use client';

import { ChevronDown, Phone, ScanFace, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { Avatar } from '../../../components/field/avatar';
import { FaceSetup } from '../../../components/field/face-setup';
import { ProfileView } from '../../../components/field/profile-view';
import { Select } from '../../../components/select';
import { StateNote } from '../../../components/ui';
import { dayLabel, dmy, filterStaff, photoSite, shiftState, type StaffData } from '../../../lib/staff';
import { useApi } from '../../../lib/use-api';

const PENDING: Record<string, string> = { leave: 'Chờ duyệt nghỉ', swap: 'Chờ duyệt đổi ca' };

/**
 * Nhân viên của tôi: mọi người đang biên chế tại các mục tiêu cán bộ phụ trách (và chính cán bộ), dạng danh sách.
 * Bấm một người để xem lịch ca 2 tuần, hồ sơ, gọi điện, xin nghỉ hoặc đổi ca thay cho họ.
 */
export default function MyStaff() {
  const { can } = useAuth();
  const data = useApi<StaffData>('/api/staff/mine');
  const [q, setQ] = useState('');
  const [siteId, setSiteId] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    employeeId: string;
    siteId: string;
    view: 'profile' | 'face';
  } | null>(null);
  const d = data.data;
  const employee = d?.items.find((m) => m.id === detail?.employeeId);
  const list = d ? filterStaff(d.items, q, siteId) : [];
  const today = d?.today ?? '';

  return (
    <div className="space-y-3">
      <div className="flex items-baseline gap-2">
        <h1 className="text-[17px] font-extrabold">Nhân viên của tôi</h1>
        {d ? <span className="text-xs text-muted">{d.items.length} người</span> : null}
      </div>
      <div className="flex gap-2">
        <input
          className="input min-w-0 flex-1"
          placeholder="Tìm theo tên"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {d && d.sites.length > 1 ? (
          <Select className="input w-[45%]" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
            <option value="">Mọi mục tiêu</option>
            {d.sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        ) : null}
      </div>
      <StateNote loading={data.loading && !d} error={data.error} />
      {d?.truncated ? (
        <p className="text-xs text-muted">Danh sách dài, chỉ hiện 500 người đầu: chọn mục tiêu để lọc.</p>
      ) : null}
      <ul className="glass divide-y divide-[var(--c-line)]">
        {list.map((m) => {
          const ps = photoSite(m);
          const faceSite =
            m.assignments.find((a) => a.siteId === siteId)?.siteId ??
            m.assignments[0]?.siteId ??
            m.shifts.find(
              (s) =>
                Math.abs(Date.parse(s.workDate) - Date.parse(today)) <= 86_400_000 &&
                d?.sites.some((site) => site.id === s.siteId),
            )?.siteId;
          const isOpen = open === m.id;
          const todayShifts = m.shifts.filter((s) => s.workDate === today && s.absence !== 'swapped');
          const upcoming = m.shifts.filter((s) => s.workDate >= today);
          return (
            <li key={m.id}>
              <button
                className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left"
                onClick={() => setOpen(isOpen ? null : m.id)}
                aria-expanded={isOpen}
              >
                {ps ? (
                  <Avatar siteId={ps} employeeId={m.id} name={m.fullName} hasPhoto={m.hasPhoto} size={40} />
                ) : (
                  <span className="size-10 shrink-0 rounded-full bg-track" />
                )}
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[13.5px]">
                    {m.fullName}
                    {m.self ? <span className="ml-1 text-xs font-normal text-brand-700">(tôi)</span> : null}
                  </b>
                  <span className="block truncate text-[12px] text-muted">
                    {todayShifts.length
                      ? `Hôm nay: ${todayShifts.map((s) => `${s.shift.name} (${shiftState(s).label})`).join(', ')}`
                      : 'Hôm nay không có ca'}
                    {m.assignments.length ? ` · ${m.assignments.map((a) => a.siteName).join(', ')}` : ''}
                  </span>
                  {m.pending.length ? (
                    <span className="block text-[11.5px] font-semibold text-amber-700">
                      {m.pending.map((p) => `${PENDING[p.type]} ${dmy(p.workDate).slice(0, 5)}`).join(' · ')}
                    </span>
                  ) : null}
                </span>
                <ChevronDown size={16} className={`shrink-0 transition ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen ? (
                <div className="space-y-2 px-3 pb-3 text-[13px]">
                  <div className="flex items-center gap-2">
                    <b className="text-[14px]">{m.fullName}</b>
                    {m.phone ? (
                      <a
                        className="grid size-8 place-items-center rounded-full border border-[var(--c-line)] text-brand-700"
                        href={`tel:${m.phone}`}
                        aria-label={`Gọi ${m.fullName}`}
                        title={m.phone}
                      >
                        <Phone size={15} />
                      </a>
                    ) : null}
                    {m.title ? <span className="text-muted">{m.title}</span> : null}
                  </div>
                  <ul className="rounded-md border border-[var(--c-line)]">
                    {upcoming.length === 0 ? (
                      <li className="px-2.5 py-2 text-muted">Chưa có ca nào trong 2 tuần tới.</li>
                    ) : null}
                    {upcoming.map((s) => {
                      const st = shiftState(s);
                      return (
                        <li
                          key={s.id}
                          className="flex gap-2 border-b border-[var(--c-line)] px-2.5 py-1.5 last:border-0"
                        >
                          <span className="w-[62px] shrink-0 text-[12px]">{dayLabel(s.workDate)}</span>
                          <span className="min-w-0 flex-1">
                            {s.shift.name} {s.shift.startTime}–{s.shift.endTime}
                            <span className="block truncate text-[11.5px] text-muted">{s.siteName}</span>
                          </span>
                          <span className={`shrink-0 text-[12px] font-semibold ${st.cls}`}>{st.label}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="grid grid-cols-2 gap-2">
                    {ps ? (
                      <button
                        className="btn"
                        onClick={() => setDetail({ employeeId: m.id, siteId: ps, view: 'profile' })}
                      >
                        Hồ sơ
                      </button>
                    ) : null}
                    {faceSite && can('attendance.write') ? (
                      <button
                        className="btn"
                        onClick={() => setDetail({ employeeId: m.id, siteId: faceSite, view: 'face' })}
                      >
                        <ScanFace size={16} /> Đăng ký khuôn mặt
                      </button>
                    ) : null}
                    {can('requests.write') ? (
                      <>
                        <Link className="btn btn-accent" href={`/thao-tac?tab=nghi&emp=${m.id}`}>
                          Xin nghỉ
                        </Link>
                        <Link className="btn btn-accent" href={`/thao-tac?tab=doi-ca&emp=${m.id}`}>
                          Đổi ca
                        </Link>
                      </>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
        {d && list.length === 0 ? (
          <li className="px-3 py-3 text-[13px] text-muted">
            {d.items.length
              ? 'Không có ai khớp bộ lọc.'
              : 'Chưa có nhân viên nào biên chế tại mục tiêu của bạn.'}
          </li>
        ) : null}
      </ul>
      {detail && employee ? (
        <div
          className="fixed inset-0 z-40 flex items-end bg-black/50 sm:items-center sm:justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={detail.view === 'face' ? 'Đăng ký khuôn mặt' : 'Hồ sơ nhân viên'}
        >
          <div className="glass !bg-surface max-h-[92dvh] w-full overflow-y-auto p-3 sm:max-w-[480px]">
            <div className="mb-2 flex items-center">
              <b>{employee.fullName}</b>
              <button className="ml-auto p-1" aria-label="Đóng" onClick={() => setDetail(null)}>
                <X size={18} />
              </button>
            </div>
            {detail.view === 'face' ? (
              <FaceSetup
                siteId={detail.siteId}
                employeeId={employee.id}
                name={employee.fullName}
                hasPhoto={employee.hasPhoto}
                onChanged={data.reload}
                onBack={() => setDetail(null)}
              />
            ) : (
              <ProfileView
                siteId={detail.siteId}
                employeeId={employee.id}
                name={employee.fullName}
                hasPhoto={employee.hasPhoto}
                canEdit={can('attendance.write')}
                onChanged={data.reload}
              />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
