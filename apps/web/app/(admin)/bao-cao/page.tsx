import { PageHeader } from '../../../components/ui';
import { REPORT_BY_SITE, REPORT_METHODS } from '../../../lib/ops-mock';

export default function ReportsPage() {
  return (
    <>
      <PageHeader title="Báo cáo" sub="Tháng 12/2026, dữ liệu minh họa. Xuất file có ở giai đoạn P5." />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="glass p-4">
          <h2 className="hud mb-3">Công thực tế / kế hoạch theo mục tiêu</h2>
          {REPORT_BY_SITE.map((r) => {
            const pct = Math.round((r.actual / r.planned) * 100);
            return (
              <div key={r.name} className="mb-3">
                <div className="flex justify-between text-[13px]">
                  <span>{r.name}</span>
                  <span className="font-mono text-xs">
                    {r.actual}/{r.planned} · {pct}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-[1px] bg-[#eee7d2]">
                  <i className="block h-full bg-brand-500" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <div className="glass p-4">
          <h2 className="hud mb-3">Kiểm soát phương thức chấm</h2>
          {REPORT_METHODS.map((m) => (
            <div key={m.label} className="mb-3">
              <div className="flex justify-between text-[13px]">
                <span>{m.label}</span>
                <span className="font-mono text-xs">{m.pct}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-[1px] bg-[#eee7d2]">
                <i className="block h-full bg-ink" style={{ width: `${m.pct}%` }} />
              </div>
            </div>
          ))}
          <p className="mt-2 text-xs text-[#6b5d33]">
            Tỷ lệ chọn tay hoặc từ xa cao bất thường sẽ được gắn cờ kiểm tra.
          </p>
        </div>
      </div>
    </>
  );
}
