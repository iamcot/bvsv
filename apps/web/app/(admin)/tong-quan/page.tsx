import Link from 'next/link';
import { Kpi, PageHeader, Pill } from '../../../components/ui';
import { CUSTOMERS, EMPLOYEES, ORG_TREE, SITE_COUNT, orgStats } from '../../../lib/mock';

export default function OverviewPage() {
  const active = EMPLOYEES.filter((e) => e.status !== 'resigned');
  const noFace = active.filter((e) => e.face === 'none').length;
  return (
    <>
      <PageHeader title="Tổng quan" sub="Dữ liệu minh họa. Bảng trực ca và cảnh báo sẽ có ở giai đoạn P4." />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Nhân sự đang làm"
          value={active.length}
          hint={`${EMPLOYEES.length - active.length} đã nghỉ`}
        />
        <Kpi label="Khách hàng" value={CUSTOMERS.length} />
        <Kpi label="Mục tiêu" value={SITE_COUNT} />
        <Kpi label="Chưa đăng ký khuôn mặt" value={noFace} hint="Cần đăng ký trước khi chấm FaceID" />
      </div>

      <div className="glass p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
          Theo miền <Pill cls="p-gold">{ORG_TREE.children.length}</Pill>
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          {ORG_TREE.children.map((r) => {
            const s = orgStats(r);
            return (
              <Link
                key={r.id}
                href="/to-chuc"
                className="rounded-md border border-[rgb(150_120_40/0.2)] bg-surface/60 p-3 hover:bg-surface"
              >
                <div className="hud">{r.code}</div>
                <div className="mt-1 font-semibold">{r.name}</div>
                <div className="mt-2 flex gap-4 font-mono text-[13px]">
                  <span>{s.employees} NV</span>
                  <span>{s.sites} mục tiêu</span>
                  <span>{r.children.length} CN</span>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </>
  );
}
