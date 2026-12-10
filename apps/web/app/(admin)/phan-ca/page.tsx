import { PageHeader } from '../../../components/ui';
import { ROSTER, ROSTER_SITES, WEEK_DAYS } from '../../../lib/ops-mock';

export default function RosterPage() {
  return (
    <>
      <PageHeader
        title="Phân ca"
        sub="Tuần 07/12 – 13/12/2026. Số nhân sự được phân theo từng mục tiêu và ngày (minh họa)."
      />
      <div className="glass overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="th">Mục tiêu</th>
              {WEEK_DAYS.map((d) => (
                <th key={d} className="th text-center">
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROSTER_SITES.map((s) => (
              <tr key={s}>
                <td className="td font-semibold whitespace-nowrap">{s}</td>
                {ROSTER[s]!.map((c, i) => (
                  <td key={i} className="td text-center">
                    <span className="pill p-gold">{c[0]}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
