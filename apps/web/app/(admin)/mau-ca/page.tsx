import { Plus } from 'lucide-react';
import { PageHeader } from '../../../components/ui';
import { HOLIDAYS, SHIFTS } from '../../../lib/ops-mock';

export default function ShiftsPage() {
  return (
    <>
      <PageHeader
        title="Mẫu ca"
        sub="Khung giờ chấm cài theo ca (ví dụ 6h–8h, 17h–22h), không phải khung khóa. Ca qua đêm tính theo ngày bắt đầu ca."
        actions={
          <button className="btn btn-accent" disabled>
            <Plus size={15} /> Thêm mẫu ca
          </button>
        }
      />
      <div className="glass mb-4 overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {['Mã', 'Tên ca', 'Giờ ca', 'Khung giờ chấm', 'Giờ đêm', 'Công'].map((h) => (
                <th key={h} className="th">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SHIFTS.map((s) => (
              <tr key={s.code}>
                <td className="td font-mono text-xs">{s.code}</td>
                <td className="td font-semibold">{s.name}</td>
                <td className="td font-mono text-xs">{s.time}</td>
                <td className="td">{s.window}</td>
                <td className="td font-mono text-xs">{s.night}</td>
                <td className="td font-mono">{s.work}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="glass p-4">
        <h2 className="hud mb-2">Lịch ngày lễ</h2>
        <ul className="text-[13px]">
          {HOLIDAYS.map((h) => (
            <li
              key={h.date}
              className="flex gap-3 border-t border-[rgb(150_120_40/0.12)] py-2 first:border-0"
            >
              <span className="w-28 font-mono text-xs">{h.date}</span>
              {h.name}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
