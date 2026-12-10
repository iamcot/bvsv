import type { ReactNode } from 'react';

export function PageHeader({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <div>
        <h1 className="text-[22px] font-extrabold">{title}</h1>
        {sub ? <p className="mt-0.5 text-[13px] text-[#6b5d33]">{sub}</p> : null}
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
      {hint ? <div className="mt-1.5 text-xs text-[#6b5d33]">{hint}</div> : null}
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
      <td colSpan={colSpan} className="td py-8 text-center text-[#6b5d33]">
        {text}
      </td>
    </tr>
  );
}
