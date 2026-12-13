'use client';

import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { DataTable } from '../../../components/data-table';
import { PageHeader, Pill, StateNote } from '../../../components/ui';
import { postJson, useApi } from '../../../lib/use-api';

type Manifest = {
  name: string;
  tag: string;
  status: 'ok' | 'failed';
  startedAt: string;
  finishedAt: string;
  durationSec: number;
  dbBytes: number | null;
  filesBytes: number | null;
  mirrored: boolean;
  error: string | null;
  s3?: { status: 'ok' | 'failed'; at: string; error: string | null } | null;
};
type S3Info = {
  enabled: boolean;
  keepDays: number;
  encrypted: boolean;
  bucket: string | null;
  lastAttempt: { name: string; status: 'ok' | 'failed'; at: string; error: string | null } | null;
  lastOk: { name: string; at: string } | null;
};
type Status = {
  dir: string;
  running: boolean;
  level: 'ok' | 'warn' | 'bad';
  ageHours: number | null;
  staleHours: number;
  lastOk: Manifest | null;
  freeBytes: number | null;
  keepDays: number;
  mirrorDir: boolean;
  s3: S3Info;
};
type Data = { status: Status; items: Manifest[] };

const fmt = (s: string) =>
  new Date(s).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'medium',
  });
const mb = (n: number | null) => (n === null ? '-' : `${(n / 1048576).toFixed(n < 10485760 ? 2 : 1)} MB`);
const TAG: Record<string, string> = {
  scheduled: 'Theo lịch đêm',
  manual: 'Chạy tay',
  'pre-update': 'Trước khi cập nhật',
  'pre-restore': 'Trước khi khôi phục',
};

export default function BackupPage() {
  const { can } = useAuth();
  const allowed = can('backup.manage');
  const [tick, setTick] = useState(0);
  const list = useApi<Data>(allowed ? `/api/admin/backups?t=${tick}` : null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  if (!allowed)
    return (
      <>
        <PageHeader title="Sao lưu dữ liệu" />
        <p className="text-sm text-muted">Chỉ quản trị hệ thống xem được mục này.</p>
      </>
    );

  async function run() {
    setBusy(true);
    setMsg('');
    const r = await postJson<{ started: boolean }>('/api/admin/backups/run', {});
    setMsg(r.error ?? 'Đã bắt đầu sao lưu. Làm mới sau ít phút để xem kết quả.');
    setBusy(false);
    setTimeout(() => setTick((t) => t + 1), 4000);
  }
  async function verify(name: string) {
    setMsg('Đang kiểm tra...');
    const r = await postJson<{ ok: boolean; problems: string[] }>(`/api/admin/backups/${name}/verify`, {});
    setMsg(
      r.error ??
        (r.data?.ok
          ? `${name}: nguyên vẹn (mã băm khớp, file nén đọc được).`
          : `${name}: ${r.data?.problems.join('; ')}`),
    );
  }

  const s = list.data?.status;
  const level = s?.level ?? 'bad';
  return (
    <>
      <PageHeader
        title="Sao lưu dữ liệu"
        sub="Sao lưu cơ sở dữ liệu và ảnh mỗi đêm bằng scripts/backup.sh (pm2 chạy 02:30), thêm một lần trước mỗi lần cập nhật. Khôi phục làm ở máy chủ bằng scripts/restore.sh, xem docs/ops/sao-luu-khoi-phuc.md."
        actions={
          <>
            <button className="btn" onClick={() => setTick((t) => t + 1)}>
              Làm mới
            </button>
            <button className="btn btn-accent" disabled={busy || s?.running} onClick={() => void run()}>
              {s?.running ? 'Đang sao lưu...' : 'Sao lưu ngay'}
            </button>
          </>
        }
      />
      <StateNote loading={list.loading && !list.data} error={list.error}>
        {s ? (
          <section className="glass mb-4 space-y-1 p-4 lg:p-5 text-[14px]">
            <div className="flex items-center gap-2">
              <Pill cls={level === 'ok' ? 'p-ok' : level === 'warn' ? 'p-warn' : 'p-bad'}>
                {level === 'ok' ? 'Bình thường' : level === 'warn' ? 'Lượt gần nhất lỗi' : 'Cần xử lý'}
              </Pill>
              <span>
                {s.lastOk
                  ? `Bản thành công gần nhất: ${fmt(s.lastOk.finishedAt)} (${s.ageHours} giờ trước)`
                  : 'Chưa có bản sao lưu thành công nào.'}
              </span>
            </div>
            {level === 'bad' ? (
              <p className="text-red-700">
                Quá {s.staleHours} giờ chưa có bản sao lưu thành công. Kiểm tra pm2 (bvsv-backup) và dung
                lượng đĩa.
              </p>
            ) : null}
            <p className="text-muted">
              Thư mục: {s.dir} · giữ {s.keepDays} ngày (luôn giữ 3 bản mới nhất) · còn trống{' '}
              {s.freeBytes === null ? '-' : `${(s.freeBytes / 1073741824).toFixed(1)} GB`} · sao chép sang đĩa
              phụ: {s.mirrorDir ? 'có' : 'chưa bật (BACKUP_MIRROR_DIR)'}
            </p>
            <p className="text-muted">
              Đẩy lên S3:{' '}
              {!s.s3.enabled ? (
                'chưa bật (BACKUP_S3_ENABLED, xem docs/ops/sao-luu-s3.md)'
              ) : (
                <>
                  bucket {s.s3.bucket ?? '?'} · giữ {s.s3.keepDays} ngày ·{' '}
                  {s.s3.encrypted ? 'mã hóa phía client' : 'không mã hóa phía client'} · lần gần nhất{' '}
                  {s.s3.lastAttempt ? (
                    <Pill cls={s.s3.lastAttempt.status === 'ok' ? 'p-ok' : 'p-bad'}>
                      {s.s3.lastAttempt.status === 'ok' ? 'Thành công' : 'Lỗi'}
                    </Pill>
                  ) : (
                    'chưa có'
                  )}{' '}
                  {s.s3.lastAttempt ? fmt(s.s3.lastAttempt.at) : ''}
                  {s.s3.lastAttempt?.error ? ` (${s.s3.lastAttempt.error})` : ''}
                  {s.s3.lastAttempt?.status === 'failed' && s.s3.lastOk
                    ? ` · lần thành công gần nhất ${fmt(s.s3.lastOk.at)}`
                    : ''}
                </>
              )}
            </p>
          </section>
        ) : null}
        {msg ? <p className="mb-3 text-[14px]">{msg}</p> : null}
        <DataTable
          rows={list.data?.items ?? []}
          rowKey={(x) => x.name}
          empty="Chưa có bản sao lưu nào."
          columns={[
            {
              key: 'at',
              header: 'Thời điểm (giờ VN)',
              cell: (x) => fmt(x.finishedAt),
              className: 'whitespace-nowrap',
            },
            { key: 'tag', header: 'Loại', cell: (x) => TAG[x.tag] ?? x.tag },
            { key: 'db', header: 'Dữ liệu', cell: (x) => mb(x.dbBytes), align: 'right' },
            { key: 'f', header: 'Ảnh', cell: (x) => mb(x.filesBytes), align: 'right' },
            { key: 'd', header: 'Thời gian', cell: (x) => `${x.durationSec}s`, align: 'right' },
            { key: 'm', header: 'Đĩa phụ', cell: (x) => (x.mirrored ? 'Có' : '-') },
            {
              key: 's3',
              header: 'S3',
              cell: (x) =>
                !x.s3 ? (
                  '-'
                ) : (
                  <Pill cls={x.s3.status === 'ok' ? 'p-ok' : 'p-bad'}>
                    {x.s3.status === 'ok' ? 'Đã đẩy' : 'Lỗi'}
                  </Pill>
                ),
            },
            {
              key: 'status',
              header: 'Kết quả',
              cell: (x) =>
                x.status === 'ok' ? (
                  <Pill cls={x.error ? 'p-warn' : 'p-ok'}>
                    {x.error ? 'Xong, có cảnh báo' : 'Thành công'}
                  </Pill>
                ) : (
                  <Pill cls="p-bad">Lỗi</Pill>
                ),
            },
            {
              key: 'e',
              header: 'Ghi chú',
              cell: (x) => [x.error, x.s3?.error].filter(Boolean).join(' · '),
              className: 'text-soft',
            },
            {
              key: 'act',
              header: '',
              cell: (x) =>
                x.status === 'ok' ? (
                  <button className="btn !px-2 !py-1" onClick={() => void verify(x.name)}>
                    Kiểm tra
                  </button>
                ) : null,
            },
          ]}
        />
      </StateNote>
      <TestResetCard />
    </>
  );
}

type ResetData = { enabled: boolean; items: { table: string; label: string; rows: number }[] };

/** Xóa sạch dữ liệu vận hành thử (chấm công trở lên). Chỉ hiện khi máy chủ bật ALLOW_TEST_RESET. */
function TestResetCard() {
  const data = useApi<ResetData>('/api/admin/test-reset');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  if (!data.data?.enabled) return null;
  const total = data.data.items.reduce((n, i) => n + i.rows, 0);
  async function run() {
    setBusy(true);
    setMsg('Đang sao lưu rồi xóa, vui lòng chờ...');
    const r = await postJson<{ ok: boolean }>('/api/admin/test-reset', { confirm });
    setBusy(false);
    if (r.error) return void setMsg(r.error);
    setMsg('Đã xóa sạch dữ liệu thử. Bản sao lưu trước khi xóa có trong danh sách trên (loại pre-reset).');
    setConfirm('');
    data.reload();
  }
  return (
    <section className="glass mt-6 space-y-3 p-4 lg:p-5 text-[14px]">
      <h2 className="text-[15px] font-semibold">Xóa dữ liệu thử</h2>
      <p className="text-muted">
        Dùng sau khi thử nghiệm: xóa sạch mọi thứ sinh ra từ vận hành hằng ngày, từ chấm công trở lên (bảng
        bên dưới). Giữ nguyên tài khoản, tổ chức, khách hàng, mục tiêu, vị trí, nhân sự, ca mẫu, định biên,
        hợp đồng, phải thu, chi phí, mức lương và cấu hình. Hệ thống tự sao lưu trước khi xóa; không hoàn tác
        được ngoài việc khôi phục bản sao lưu đó. Tính năng chỉ có trên máy chủ demo/thử nghiệm.
      </p>
      <table className="w-full max-w-md">
        <tbody>
          {data.data.items.map((i) => (
            <tr key={i.table}>
              <td className="py-0.5">{i.label}</td>
              <td className="py-0.5 text-right">{i.rows.toLocaleString('vi-VN')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="input !w-44"
          placeholder="Gõ XOA để xác nhận"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        <button
          className="btn btn-accent"
          disabled={busy || confirm !== 'XOA' || total === 0}
          onClick={() => void run()}
        >
          Xóa sạch dữ liệu thử
        </button>
      </div>
      {msg ? <p>{msg}</p> : null}
    </section>
  );
}
