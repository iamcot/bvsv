import { StaffingView } from '../../../../components/reports/staffing-view';

export default function StaffingReportPage() {
  return (
    <StaffingView
      title="Báo cáo quân số"
      sub="Quân số theo ngày: định biên, đã xếp, đã chấm vào, thiếu và thừa theo khách hàng, mục tiêu, vị trí và ca."
    />
  );
}
