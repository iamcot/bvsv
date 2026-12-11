import type { ReactNode } from 'react';
import { WorkUnitNote } from './work-unit';

/** `scoped`: trang lọc theo "phạm vi làm việc", hiện dòng "Đang xem: …" khi đang lọc. */
export function PageHeader({
  title,
  sub,
  actions,
  scoped,
}: {
  title: string;
  sub?: string;
  actions?: ReactNode;
  scoped?: boolean;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <div>
        <h1 className="text-[22px] font-extrabold">{title}</h1>
        {sub ? <p className="mt-0.5 text-[13px] text-muted">{sub}</p> : null}
        {scoped ? <WorkUnitNote /> : null}
      </div>
      {actions ? <div className="ml-auto flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function Kpi({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="glass kpi px-4 py-3.5">
      <div className="hud">{label}</div>
      <div className="mt-1.5 font-mono text-[28px] leading-none font-bold">{value}</div>
      {hint ? <div className="mt-1.5 text-xs text-muted">{hint}</div> : null}
    </div>
  );
}

export function Pill({ cls, children }: { cls: string; children: ReactNode }) {
  return <span className={`pill ${cls}`}>{children}</span>;
}

export function EmptyRow({
  colSpan,
  text = 'Không có kết quả phù hợp.',
}: {
  colSpan: number;
  text?: string;
}) {
  return (
    <tr>
      <td colSpan={colSpan} className="td py-8 text-center text-muted">
        {text}
      </td>
    </tr>
  );
}

export function StateNote({
  loading,
  error,
  children,
}: {
  loading: boolean;
  error: string;
  children?: ReactNode;
}) {
  if (error) {
    return (
      <p
        role="alert"
        className="mb-3 rounded-[2px] border-l-[3px] border-red-600 bg-red-100/60 px-3 py-2 text-[13px] text-red-800"
      >
        {error}
      </p>
    );
  }
  if (loading) return <p className="hud mb-3">Đang tải…</p>;
  return <>{children}</>;
}
