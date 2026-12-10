import { Lock } from 'lucide-react';
import { PageHeader, Pill } from '../../../components/ui';
import { PERIODS } from '../../../lib/ops-mock';

export default function PeriodsPage() {
  return (
    <>
      <PageHeader
        title="Kỳ công"
        sub="Ngày nào chốt công ngày đó: khóa tự động theo cấu hình, sửa chỉ qua đơn giải trình."
      />
      <div className="grid gap-3 md:grid-cols-3">
        {PERIODS.map((p) => (
          <div key={p.id} className="glass kpi p-4">
            <div className="hud">{p.range}</div>
            <div className="mt-1 text-lg font-bold">{p.label}</div>
            <div className="mt-3 flex items-center gap-2">
              <Pill cls={p.cls}>{p.status}</Pill>
              <span className="flex items-center gap-1 font-mono text-xs text-[#6b5d33]">
                <Lock size={12} /> {p.lockedDays} ngày khóa
              </span>
            </div>
            <button className="btn mt-4 w-full" disabled>
              {p.status === 'Đang mở' ? 'Chốt nháp' : 'Xem bảng công'}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
