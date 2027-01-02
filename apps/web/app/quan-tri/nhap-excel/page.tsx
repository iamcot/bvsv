'use client';

import { CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '../../../components/auth-provider';
import { PageHeader, Pill } from '../../../components/ui';
import { UploadProgress } from '../../../components/upload-progress';
import { apiUpload } from '../../../lib/auth';
import { checkExcel } from '../../../lib/upload';
import { downloadFile, readError, useApi } from '../../../lib/use-api';

type Issue = { row: number; column?: string; severity: 'error' | 'warning'; message: string };
type Report = {
  validRows: number;
  errors: number;
  warnings: number;
  byMessage: Record<string, number>;
  issues: Issue[];
  committed: boolean;
  written?: Record<string, unknown>;
};

const KINDS = [
  { value: 'employees', label: 'Danh sách nhân viên', hint: 'File có sheet DSNV (và sheet Tổng hợp nếu có)' },
  {
    value: 'nvbv',
    label: 'Danh sách nhân viên bảo vệ (nvbv)',
    hint: 'Sheet NVBV (+ CBNV): Khu vực = khách hàng đã có, Mục tiêu = chi nhánh của khách. Bấm "Tải file mẫu" để xem đúng cột',
  },
] as const;
// Mẫu "Danh sách khách hàng" (customers) đã ẩn khỏi giao diện (13/12/2026); API và CLI vẫn đọc được.

/** Xuất danh mục ra Excel: chỉ hiện danh mục người dùng có quyền, dữ liệu lọc theo phạm vi của họ. */
function ExportCard() {
  const { can } = useAuth();
  const kinds = useApi<{ kind: string; label: string }[]>(
    can('people.read') || can('sites.read') ? '/api/admin/export' : null,
  );
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  async function down(kind: string) {
    setBusy(kind);
    setMsg((await downloadFile(`/api/admin/export/${kind}`, `${kind}.xlsx`)) ?? '');
    setBusy('');
  }
  return (
    <section className="glass mb-4 space-y-3 p-4 lg:p-5">
      <h2 className="text-base font-semibold">Xuất dữ liệu ra Excel</h2>
      <p className="text-sm opacity-70">
        Chỉ gồm dữ liệu trong phạm vi quản lý của bạn. CCCD chỉ có 4 số cuối. Mỗi lần xuất được ghi nhật ký hệ
        thống.
      </p>
      <div className="flex flex-wrap gap-2">
        {(kinds.data ?? []).map((k) => (
          <button key={k.kind} className="btn" disabled={busy !== ''} onClick={() => void down(k.kind)}>
            <FileSpreadsheet size={15} /> {busy === k.kind ? 'Đang xuất...' : k.label}
          </button>
        ))}
      </div>
      {msg ? <p className="text-sm text-red-400">{msg}</p> : null}
    </section>
  );
}

export default function ImportExcelPage() {
  const [kind, setKind] = useState<'employees' | 'nvbv'>('employees');
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<number | null>(null);

  async function send(commit: boolean) {
    if (!file) return;
    setBusy(true);
    setError('');
    setProgress(0);
    try {
      const body = new FormData();
      body.set('kind', kind);
      body.set('file', file);
      body.set('commit', commit ? '1' : '0');
      const res = await apiUpload('/nhap-excel/upload', body, { onProgress: setProgress });
      if (!res.ok) throw new Error(await readError(res));
      setReport((await res.json()) as Report);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Có lỗi xảy ra, vui lòng thử lại.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Nhập, xuất dữ liệu Excel"
        sub="Nhập: tải file lên → xem trước và lỗi theo từng dòng → xác nhận ghi. Chạy lại cùng file không tạo trùng."
      />
      <ExportCard />
      <div className="glass mb-4 grid gap-4 p-4 lg:p-5 md:grid-cols-2">
        <div className="space-y-2">
          {KINDS.map((k) => (
            <label key={k.value} className="flex cursor-pointer items-start gap-2">
              <input
                type="radio"
                name="kind"
                checked={kind === k.value}
                onChange={() => {
                  setKind(k.value);
                  setReport(null);
                }}
              />
              <span>
                <span className="font-semibold">{k.label}</span>
                <span className="block text-xs opacity-70">{k.hint}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="space-y-3">
          <label className="btn cursor-pointer">
            <FileSpreadsheet size={15} /> {file ? file.name : 'Chọn file .xlsx'}
            <input
              type="file"
              accept=".xlsx"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                const bad = f ? checkExcel(f) : null;
                setFile(bad ? null : f);
                setError(bad ?? '');
                setReport(null);
              }}
            />
          </label>
          <div className="flex gap-2">
            <button className="btn" disabled={!file || busy} onClick={() => void send(false)}>
              <Upload size={15} /> Kiểm tra
            </button>
            <button
              className="btn btn-accent"
              disabled={!report || report.committed || report.validRows === 0 || busy}
              onClick={() => void send(true)}
            >
              <CheckCircle2 size={15} /> Xác nhận ghi {report ? `${report.validRows} dòng` : ''}
            </button>
          </div>
          {kind === 'nvbv' && (
            <button
              className="btn"
              onClick={() =>
                void downloadFile('/nhap-excel/mau', 'mau-nvbv.xlsx').then((m) => m && setError(m))
              }
            >
              <FileSpreadsheet size={15} /> Tải file mẫu
            </button>
          )}
          <UploadProgress fraction={progress} />
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
        </div>
      </div>

      {report && (
        <div className="glass overflow-x-auto p-4 lg:p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Pill cls="p-ok">{report.validRows} dòng hợp lệ</Pill>
            <Pill cls={report.errors ? 'p-bad' : 'p-ok'}>{report.errors} lỗi (bỏ dòng)</Pill>
            <Pill cls="p-warn">{report.warnings} cảnh báo</Pill>
          </div>
          {report.committed ? (
            <p className="mb-3 text-sm text-emerald-500">
              Đã ghi vào hệ thống. <WrittenSummary written={report.written} />{' '}
              <Link className="underline" href="/quan-tri/nhan-su">
                Xem danh sách nhân sự
              </Link>
            </p>
          ) : (
            <p className="mb-3 text-sm text-amber-500">
              Đây mới là bước kiểm tra, dữ liệu <b>chưa được ghi</b>. Bấm &quot;Xác nhận ghi&quot; để lưu vào
              hệ thống.
            </p>
          )}
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {['Dòng', 'Cột', 'Mức', 'Nội dung'].map((h) => (
                  <th key={h} className="th">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.issues.map((i, n) => (
                <tr key={n}>
                  <td className="td text-xs">{i.row}</td>
                  <td className="td">{i.column ?? '-'}</td>
                  <td className="td">
                    <Pill cls={i.severity === 'error' ? 'p-bad' : 'p-warn'}>
                      {i.severity === 'error' ? 'Lỗi' : 'Cảnh báo'}
                    </Pill>
                  </td>
                  <td className="td">{i.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {report.issues.length === 0 && <p className="text-sm opacity-70">Không có vấn đề nào.</p>}
        </div>
      )}
    </>
  );
}

type Written = {
  employees?: { created: number; existing: number };
  customers?: number;
  sites?: number;
  branches?: number;
  unmatchedAreas?: string[];
  officers?: { profiles?: number; linked?: number };
};

/** Tóm tắt kết quả ghi bằng lời thay cho JSON thô. */
function WrittenSummary({ written }: { written?: Record<string, unknown> }) {
  const w = (written ?? {}) as Written;
  const parts = [
    w.employees && `${w.employees.created} nhân viên mới, ${w.employees.existing} đã có từ trước`,
    w.branches ? `${w.branches} chi nhánh mới` : null,
    w.sites ? `${w.sites} mục tiêu mới` : null,
    w.customers ? `${w.customers} khách hàng mới` : null,
    w.officers?.profiles
      ? `${w.officers.profiles} hồ sơ cán bộ nghiệp vụ (${w.officers.linked ?? 0} gắn tài khoản)`
      : null,
    w.unmatchedAreas?.length
      ? `${w.unmatchedAreas.length} khu vực không khớp khách hàng nào nên chưa gắn mục tiêu: ${w.unmatchedAreas.join(', ')}`
      : null,
  ].filter(Boolean);
  return <>{parts.length ? `${parts.join(', ')}.` : ''}</>;
}
