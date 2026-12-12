'use client';

import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { DataTable } from '../../../components/data-table';
import { PageHeader, Pill, StateNote, useActionError } from '../../../components/ui';
import { sendJson, useApi } from '../../../lib/use-api';

type Item = {
  id: string;
  kind: 'in' | 'out' | 'void';
  method: string;
  at: string;
  employee: string;
  site: { code: string; name: string };
  note: string | null;
  flags: string[] | null;
};

const KIND = { in: ['Vào ca', 'p-ok'], out: ['Ra ca', 'p-idle'], void: ['Đã hủy', 'p-bad'] } as const;
const METHOD: Record<string, string> = { qr: 'QR', manual: 'Chọn tay', remote: 'Từ xa', face: 'Khuôn mặt' };
const todayVN = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

export default function AuditPage() {
  const { can } = useAuth();
  const [date, setDate] = useState(todayVN);
  const { data, error, loading, reload } = useApi<Item[]>(`/api/attendance/history?workDate=${date}`);
  const [voidId, setVoidId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [actionErr, setActionErr] = useActionError();

  async function doVoid() {
    if (!voidId) return;
    const err = await sendJson('POST', `/api/attendance/events/${voidId}/void`, { reason: reason.trim() });
    setActionErr(err ?? '');
    if (!err) {
      setVoidId(null);
      setReason('');
      reload();
    }
  }

  return (
    <>
      <PageHeader
        title="Nhật ký chấm công"
        sub="Các lượt chấm do chính bạn thực hiện trong ngày. Hủy lượt chấm nhầm chỉ làm được trước khi khóa công; sau đó phải dùng đơn giải trình."
        actions={
          <input
            type="date"
            className="input w-auto"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            aria-label="Ngày"
          />
        }
      />
      <StateNote loading={loading && !data} error={error || actionErr}>
        {voidId ? (
          <div className="glass mb-4 flex flex-wrap items-end gap-3 p-4 lg:p-5">
            <label className="min-w-[240px] flex-1 text-[14px]">
              Lý do hủy lượt chấm
              <input
                className="input mt-1"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
              />
            </label>
            <button
              className="btn btn-accent"
              disabled={reason.trim().length < 5}
              onClick={() => void doVoid()}
            >
              Xác nhận hủy
            </button>
            <button className="btn" onClick={() => setVoidId(null)}>
              Không hủy
            </button>
          </div>
        ) : null}
        <DataTable
          rows={data ?? []}
          rowKey={(x) => x.id}
          empty="Chưa có lượt chấm nào trong ngày này."
          columns={[
            {
              key: 'at',
              header: 'Giờ máy chủ',
              cell: (x) => new Date(x.at).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
              sort: (x) => x.at,
              className: ' text-xs whitespace-nowrap',
            },
            {
              key: 'kind',
              header: 'Loại',
              cell: (x) => <Pill cls={KIND[x.kind][1]}>{KIND[x.kind][0]}</Pill>,
              sort: (x) => x.kind,
            },
            {
              key: 'employee',
              header: 'Nhân viên',
              cell: (x) => x.employee,
              sort: (x) => x.employee,
              className: 'font-semibold',
            },
            { key: 'site', header: 'Mục tiêu', cell: (x) => x.site.name, sort: (x) => x.site.name },
            { key: 'method', header: 'Phương thức', cell: (x) => METHOD[x.method] ?? x.method },
            {
              key: 'flags',
              header: 'Cờ',
              cell: (x) =>
                (x.flags ?? []).map((f) => (
                  <Pill key={f} cls="p-warn">
                    {f}
                  </Pill>
                )),
            },
            {
              key: 'note',
              header: 'Ghi chú',
              cell: (x) => x.note ?? '',
              className: 'min-w-[160px] text-soft',
            },
            {
              key: 'act',
              header: '',
              cell: (x) =>
                x.kind !== 'void' && can('attendance.write') ? (
                  <button className="btn !px-2 !py-1" onClick={() => setVoidId(x.id)}>
                    Hủy
                  </button>
                ) : null,
            },
          ]}
        />
      </StateNote>
    </>
  );
}
