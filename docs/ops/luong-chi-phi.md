# Tiền lương và chi phí (nhóm 08, C5–C7)

Bảng lương **ước tính** từ công ngày đã chốt, chi phí nhân công theo mục tiêu, doanh thu từ biên bản nghiệm thu và lợi nhuận quản trị theo mục tiêu/hợp đồng. Không thay phần mềm kế toán: thuế TNCN và các khoản kế toán tự tính nằm ngoài; kết quả xuất Excel cho kế toán đối chiếu.

## Quyền

`payroll.read` (xem) và `payroll.write` (ghi, duyệt). Mặc định: Trưởng phòng Hành chính (đọc + ghi), Kế toán (đọc + ghi), Ban lãnh đạo (đọc). Hành chính chi nhánh **không** có quyền lương (dữ liệu nhạy cảm; cấp thêm qua vai trò nếu khách muốn). Chạy lại `pnpm --filter @bvsv/db seed` để cập nhật vai trò dựng sẵn. Mọi truy vấn theo phạm vi quyền (chi nhánh của bảng lương, nhân viên, mục tiêu).

## Dữ liệu (migration `20261212700000_payroll_costs`)

| Bảng | Ý nghĩa |
| --- | --- |
| `wage_rates` | Danh mục mức lương: hình thức (tháng/giờ), mức, giờ chuẩn/tháng (mặc định 208), cộng ca đêm % (30), làm thêm % (150) |
| `employee_wages` | Mức của nhân viên theo khoảng ngày, có mức riêng và cờ đóng bảo hiểm. Đổi mức = đóng dòng cũ ngày trước đó, không sửa đè |
| `employee_allowances` | Phụ cấp cố định theo tháng, có khoảng ngày |
| `payroll_runs` / `payroll_lines` | Bảng lương một chi nhánh một tháng (nháp → duyệt); dòng chứa lương cơ bản, làm thêm, đêm, lễ, phụ cấp, bảo hiểm, khoản trừ, thực nhận và `allocation` (chia theo mục tiêu) |
| `site_costs` | Chi phí nhập tay theo mục tiêu-tháng: trang bị/đồng phục, quản lý, khác |
| `office_costs` | Chi phí văn phòng thực tế của chi nhánh trong tháng (lương, bảo hiểm, phụ cấp văn phòng); phân bổ vào bảo vệ của chi nhánh |

Tiền là `DECIMAL(18,0)` đồng. Cài đặt: `payroll.insurance` (`employeePercent` 10,5, `employerPercent` 21,5), `finance.managementPerGuard` (mặc định 1.263.000 đ).

## Công thức (`packages/shared/src/payroll.ts`, có test)

- Đơn giá giờ = lương tháng / giờ chuẩn (hình thức giờ: đơn giá).
- Giờ thường = min(giờ công, giờ chuẩn); giờ vượt giờ chuẩn trả `làm thêm %` đơn giá giờ.
- Lương cơ bản (tháng) = lương × giờ thường / giờ chuẩn: thiếu giờ thì trừ theo tỷ lệ.
- Ca đêm = giờ đêm × đơn giá × `cộng ca đêm %`. Ngày lễ = giờ làm × (hệ số lễ − 1) × đơn giá (hệ số ở bảng `holidays`).
- Bảo hiểm tính trên lương tháng nếu `insured`; thực nhận = tổng thu nhập − BH người lao động − khoản trừ nhập tay.
- Chia chi phí theo mục tiêu: theo số phút công tại từng mục tiêu, phần dư làm tròn dồn vào mục tiêu nhiều giờ nhất (`allocateByMinutes`).

Bảng lương **chưa duyệt được khi còn ngày công chưa khóa** trong tháng của chi nhánh. Tính lại bảng nháp giữ nguyên khoản trừ đã nhập; bảng đã duyệt không tính lại (mở lại trước).

## Chi phí, doanh thu, hiệu quả

- Doanh thu = biên bản nghiệm thu ở trạng thái duyệt/xác nhận/đã chuyển kế toán (chưa VAT). Biên bản nháp hiện riêng.
- Chi phí theo nhóm: lương, phụ cấp, bảo hiểm doanh nghiệp (từ bảng lương, cả nháp, đánh dấu "lương nháp"), trang bị, quản lý, văn phòng, khác. Quản lý = mức cố định (mặc định 1.263.000 đ) mỗi bảo vệ có công trong tháng, chia theo giờ công tại các mục tiêu của người đó, cộng khoản nhập tay. Văn phòng = tổng chi nhánh nhập tay (vd. CN8 500 triệu) chia đều cho số bảo vệ có công trong bảng lương của chi nhánh, rồi chia theo giờ công tại mục tiêu (theo trả lời của khách 12/12/2026, docs/08).
- Hiệu quả hợp đồng: chi phí của mục tiêu chia cho các hợp đồng theo tỷ lệ doanh thu nghiệm thu; lợi nhuận quản trị và biên; hợp đồng lỗ nằm đầu.

## API

`GET|POST|PATCH /wage-rates`, `GET|POST /employee-wages`, `GET|POST|PATCH|DELETE /employee-allowances`, `GET /payroll/timesheet?month=`, `GET|POST /payroll/runs` (`POST` tính một chi nhánh), `POST /payroll/runs/compute-all`, `GET /payroll/runs/:id`, `PATCH /payroll/lines/:id` (khoản trừ), `POST /payroll/runs/:id/approve|reopen`, `GET /payroll/export?month=` (Excel), `GET|POST|PATCH|DELETE /site-costs`, `GET|PUT /office-costs?month=`, `GET /finance/overview?month=`, `GET /finance/contracts?from=&to=`, `GET|PATCH /finance/settings`. Báo cáo dạng bảng `revenue-cost` và `contract-efficiency` ở `/report-tables`; `GET /reports/kpi` có thêm `finance` (doanh thu, chi phí, biên theo chi nhánh) cho người có `payroll.read`.

## Web

`/quan-tri/muc-luong`, `/cong-tinh-luong`, `/luong-phu-cap`, `/chi-phi-nhan-cong`, `/doanh-thu`, `/hieu-qua-hop-dong`, `/xuat-luong`; báo cáo ở `/quan-tri/bao-cao/thong-ke/revenue-cost`; cột doanh thu và biên lợi nhuận ở KPI chi nhánh.

## Chưa làm / cần khách

- Bảng lương theo mẫu kế toán thật (`Bảng lương VTB miền Nam`): đơn vị chi (CT, CTVN, Kim Hoàn, SVFB), CK1–CK5, quy chế lương. Hiện là ước tính theo công thức chung ở trên.
- Thuế TNCN; thưởng thi đua (`commendations.amount`) vào bảng lương.
- Đối chiếu phải thu/thực thu với sổ kế toán bằng dữ liệu thật (phải thu theo tháng đã có, xem PROGRESS).
- Bộ KPI 100 điểm đã có điểm, xếp loại, giải trình; trọng số là đề xuất chờ khách xác nhận.
- Nhập mức lương hàng loạt từ Excel.
