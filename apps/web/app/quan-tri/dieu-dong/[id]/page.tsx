'use client';

import { ArrowLeft, Download, Printer } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { DispatchLetterModel, LetterRun } from '@bvsv/shared';
import { EmployeePicker, type EmployeeOption } from '../../../../components/employee-picker';
import { PageHeader, Pill, StateNote } from '../../../../components/ui';
import { apiFetch } from '../../../../lib/auth';
import { downloadFile, readError, sendJson, useApi } from '../../../../lib/use-api';
import { useReturnTo } from '../../../../lib/return-to';

type Letter = {
  id: string;
  status: 'draft' | 'active' | 'cancelled';
  full: boolean;
  employeeId: string;
  replaces: { id: string; fullName: string } | null;
  fromSite: string | null;
  toSite: { id: string; name: string };
  shiftName: string | null;
  filename: string;
  letter: { employee: { hasPhoto: boolean } };
  model: DispatchLetterModel;
};

const ST = {
  draft: ['Chờ xác nhận', 'p-warn'],
  active: ['Đang hiệu lực', 'p-ok'],
  cancelled: ['Đã hủy', 'p-idle'],
} as const;

/** Ảnh lấy qua API có xác thực ⇒ tải thành object URL. */
function useBlobUrl(path: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    let made: string | null = null;
    void (async () => {
      try {
        const res = await apiFetch(path);
        if (!res.ok || !alive) return;
        made = URL.createObjectURL(await res.blob());
        setUrl(made);
      } catch {
        /* không có ảnh */
      }
    })();
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [path]);
  return url;
}

function Runs({ runs }: { runs: LetterRun[] }) {
  return <>{runs.map((r, i) => (r.bold ? <b key={i}>{r.text}</b> : <span key={i}>{r.text}</span>))}</>;
}

/** Bản xem trực tuyến của lệnh điều động, bố cục giống bản PDF in ký. */
export default function DispatchLetterPage() {
  const { id } = useParams<{ id: string }>();
  const q = useApi<Letter>(`/api/dispatches/${id}/letter`);
  const photo = useBlobUrl(q.data?.letter.employee.hasPhoto ? `/api/dispatches/${id}/photo` : null);
  const logo = useBlobUrl(q.data ? '/api/dispatches/letter-settings/logo' : null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [editReplace, setEditReplace] = useState(false);
  const [replace, setReplace] = useState<EmployeeOption | null>(null);

  async function openPdf() {
    setBusy(true);
    try {
      const res = await apiFetch(`/api/dispatches/${id}/letter.pdf`);
      if (!res.ok) return setErr(await readError(res));
      const url = URL.createObjectURL(await res.blob());
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setErr('');
    } catch {
      setErr('Không kết nối được máy chủ.');
    } finally {
      setBusy(false);
    }
  }
  async function download() {
    if (!q.data) return;
    setBusy(true);
    setErr((await downloadFile(`/api/dispatches/${id}/letter.pdf`, q.data.filename)) ?? '');
    setBusy(false);
  }
  async function saveReplace(v: EmployeeOption | null) {
    const e = await sendJson('PATCH', `/api/dispatches/${id}`, { replacesEmployeeId: v?.id ?? null });
    setErr(e ?? '');
    if (!e) {
      setEditReplace(false);
      setReplace(null);
      q.reload();
    }
  }

  const d = q.data;
  const m = d?.model;
  const returnTo = useReturnTo();
  return (
    <>
      <PageHeader
        title="Lệnh điều động nhân sự"
        sub={d ? `${d.toSite.name}${d.shiftName ? ` · ${d.shiftName}` : ''}` : undefined}
        actions={
          <>
            {returnTo ? (
              <a href={returnTo.href} className="btn btn-accent">
                <ArrowLeft size={15} /> Quay lại {returnTo.label}
              </a>
            ) : null}
            <Link href="/quan-tri/dieu-dong" className="btn">
              <ArrowLeft size={15} /> Danh sách
            </Link>
            {d && d.status !== 'cancelled' ? (
              <>
                <button className="btn" onClick={() => void openPdf()} disabled={busy}>
                  <Printer size={15} /> Mở PDF để in
                </button>
                <button className="btn btn-accent" onClick={() => void download()} disabled={busy}>
                  <Download size={15} /> Tải PDF
                </button>
              </>
            ) : null}
          </>
        }
      />
      <StateNote loading={q.loading && !d} error={q.error || err}>
        {d && m ? (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px]">
              <Pill cls={ST[d.status][1]}>{ST[d.status][0]}</Pill>
              {d.status === 'draft' ? (
                <span className="text-muted">Lệnh chờ bên quản lý nhân viên xác nhận.</span>
              ) : null}
              {d.status === 'cancelled' ? (
                <span className="text-muted">Lệnh đã hủy, không xuất PDF.</span>
              ) : null}
              {!d.full ? (
                <span className="text-muted">
                  Bạn không có quyền xem dữ liệu nhạy cảm: số CCCD và địa chỉ bị che, kể cả trong PDF.
                </span>
              ) : null}
              <span className="ml-auto flex items-center gap-2">
                Thay nhân sự: <b>{d.replaces?.fullName ?? '–'}</b>
                {d.status !== 'cancelled' ? (
                  <button className="btn !px-2 !py-1" onClick={() => setEditReplace((v) => !v)}>
                    Đổi
                  </button>
                ) : null}
              </span>
            </div>
            {editReplace ? (
              <div className="glass mb-3 grid gap-2 p-3 sm:max-w-md">
                <EmployeePicker label="Nhân sự được thay" value={replace} onChange={setReplace} />
                <div className="flex gap-2">
                  <button
                    className="btn btn-accent"
                    disabled={!replace}
                    onClick={() => void saveReplace(replace)}
                  >
                    Lưu
                  </button>
                  {d.replaces ? (
                    <button className="btn" onClick={() => void saveReplace(null)}>
                      Bỏ người được thay
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Trang giấy A4: luôn nền trắng chữ đen, cả khi giao diện tối. */}
            <div className="overflow-x-auto pb-6">
              <article
                className="mx-auto w-[210mm] max-w-none bg-white px-[18mm] pt-[12mm] pb-[16mm] text-[15px] leading-[1.45] text-black shadow-lg"
                style={{ fontFamily: '"Times New Roman", Tinos, serif', minHeight: '297mm' }}
              >
                <header className="flex items-start gap-4">
                  <div className="w-[26mm] shrink-0 text-center">
                    {logo ? (
                      <img src={logo} alt="Logo" className="mx-auto h-[25mm] w-[25mm] object-contain" />
                    ) : (
                      <div className="h-[25mm]" />
                    )}
                    <div className="mt-0.5 text-[9px] font-bold">{m.website}</div>
                  </div>
                  <div className="flex-1 pt-2 text-center font-bold">
                    <div>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
                    <div className="inline-block border-b border-black">Độc Lập - Tự Do - Hạnh Phúc</div>
                  </div>
                </header>
                <p className="mt-5 text-right italic">{m.dateLine}</p>
                <h2 className="mt-5 text-center text-[17px] font-bold">{m.title}</h2>
                <ul className="mt-4 space-y-1 pl-6 italic">
                  {m.basis.map((b, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="not-italic">-</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 indent-8 text-justify">
                  <Runs runs={m.intro} />
                </p>
                <div className="mt-4 flex gap-4">
                  <div className="-ml-[3mm] flex h-[51mm] w-[38mm] shrink-0 items-center justify-center overflow-hidden border border-dashed border-gray-400 text-[12px] text-gray-500 italic">
                    {photo ? (
                      <img src={photo} alt="Ảnh nhân sự" className="h-full w-full object-cover" />
                    ) : (
                      'Ảnh 3x4'
                    )}
                  </div>
                  <dl className="min-w-0 flex-1 italic">
                    {m.profile.map((p) => (
                      <div key={p.label} className="flex flex-wrap gap-x-10">
                        <span>
                          -{p.label}: {p.label === 'Họ và tên' ? <b>{p.value}</b> : p.value}
                        </span>
                        {p.extra ? (
                          <span>
                            {p.extra.label}: {p.extra.value}
                          </span>
                        ) : null}
                      </div>
                    ))}
                  </dl>
                </div>
                <p className="mt-4 indent-8 text-justify">
                  <Runs runs={m.assignment} />
                </p>
                <p className="mt-1 pl-8">
                  <b>Lý do:</b> {m.reason}
                </p>
                <p className="mt-1 pl-8">{m.effective}</p>
                <div className="mt-8 ml-auto w-[95mm] text-center font-bold">
                  <div>{m.companyUpper}</div>
                  <div>{m.signerTitle}</div>
                  <div className="h-[28mm]" />
                  <div>{m.signerName}</div>
                </div>
              </article>
            </div>
          </>
        ) : null}
      </StateNote>
    </>
  );
}
