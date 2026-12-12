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

## Bảng lương theo mẫu kế toán (C7)

Mẫu: bảng lương VTB miền Nam của kế toán (cột: CCCD, tài khoản, họ tên, mục tiêu, giờ, lương chính, phụ cấp, khác, tổng thu nhập, các khoản trừ, còn lại, kênh chi) và trang "KH chi lương". Màn: `/quan-tri/bang-luong-ke-toan` (menu 08 > "Bảng lương kế toán"), ba tab: Bảng lương, Kế hoạch chi, Đơn vị chi & kênh chi. Migration `20261212900000_payroll_accounting`.

- **Số tiền vẫn do công thức chung** ở trên (quỹ lương / giờ chuẩn của tháng × giờ công đã khóa; giờ chuẩn là của danh mục mức lương, ví dụ 372 giờ cho ca 12/24 đủ 31 ngày). **Không có phạt thiếu giờ/công** trên bảng công/lương: công khóa thế nào ra lương thế ấy (khách chốt 12/12/2026). Phạt vi phạm nếu có là khoản trừ kế toán tự nhập.
- **Khoản trừ chi tiết** (`payroll_lines.deduction_items`, `deduction` = tổng): Tạm ứng, Phạt vi phạm, Giảm trừ khác, Chứng chỉ PCCC / bảo vệ / CCHT, Đặt cọc đồng phục, Tiền thử việc, KPCĐ, Quỹ TTTT (danh mục `DEDUCTION_ITEMS` ở `packages/shared/src/payroll-sheet.ts`, giữ khớp với cột mẫu). **Khác** (`extra_pay`) là thu nhập cộng thêm kế toán nhập, vào tổng thu nhập. BHXH người lao động vẫn hệ thống tự tính từ mức lương (cờ đóng bảo hiểm). Khoản trừ và Khác nhập khi bảng lương còn nháp, giữ nguyên khi tính lại. Ô "Khoản trừ" cũ (một tổng) ghi thành "Giảm trừ khác".
- **Tiền chuyển** (`pay_amount`) = Còn lại làm tròn đến nghìn đồng (như `ROUND(…,-3)` của mẫu), không âm.
- **Đơn vị chi** (`pay_units`: CT, CTVN, CTBG, Kim Hoàn, SVFB…) là các công ty khác nhau trong nhóm; khách lẻ ký qua công ty nhỏ nên mỗi người được chi từ một công ty. **Kênh chi** (`pay_channels`: CK1–CK5, TM) là các lượt chuyển khoản tách nhỏ lương từ nhiều tài khoản/công ty. Hệ thống chỉ ghi nhận để kế toán chia, không suy luận lý do tách. Mỗi nhân viên có đơn vị chi và kênh chi mặc định (`employee_pay_profiles`); dòng lương lấy mặc định khi tính bảng lương, kế toán đổi từng dòng hoặc gán hàng loạt (chọn nhiều dòng, tùy chọn "dùng làm mặc định cho các tháng sau"). Đổi gán được cả khi bảng lương đã duyệt (không đổi số tiền).
- **Hồ sơ chi trả**: ngân hàng, số tài khoản (mã hóa cột, màn chỉ thấy 4 số cuối; nhật ký không ghi số tài khoản). Nhập hàng loạt: nút "Nhập hồ sơ chi trả từ Excel" nhận chính bảng lương của kế toán (.xlsx), khớp theo CCCD, lấy tài khoản, ngân hàng và kênh chi (ô CK1–CK5/TM trong dòng); xem trước rồi mới ghi; file không được lưu. Cột "ĐƠN VỊ CHI" (nếu có) được đọc. Đơn vị chi trong mẫu cũ chỉ có ở trang tổng "KH chi lương" nên lần đầu cần gán tay hoặc bổ sung cột này.
- **Kế hoạch chi**: gộp theo đơn vị chi × kênh: số lượt, số tiền, phí chuyển = số lượt × phí của kênh (mặc định 4.400 đ/lượt, TM 0; sửa ở tab Đơn vị chi & kênh chi; mẫu của kế toán có dòng tính 22.000 đ cho một số lượt nên cần xác nhận mức phí từng kênh). Người chưa gán đơn vị chi hiện ở nhóm riêng.
- **Xuất Excel** (`GET /payroll-sheet/export`, `payroll.write`, có nhật ký `payroll.export_sheet`): sheet "Bảng lương" đúng thứ tự cột mẫu, chia đoạn theo mục tiêu có dòng "Tổng cộng" và tổng toàn bảng, kèm CCCD và số tài khoản đầy đủ để kế toán chuyển khoản; sheet "KH chi lương". Mục tiêu của một người = mục tiêu có nhiều giờ công nhất trong tháng.
- API: `GET|POST|PATCH /pay-units`, `/pay-channels`; `GET|PUT /employee-pay-profile/:employeeId`; `GET /payroll-sheet?month=&orgUnitId=`, `PATCH /payroll-sheet/lines/:id` (Khác, khoản trừ), `POST /payroll-sheet/assign`, `GET /payroll-sheet/payout`, `GET /payroll-sheet/export`, `POST /payroll-sheet/import-profiles?apply=0|1` (thân là file xlsx). Seed tạo sẵn kênh CK1–CK5, TM (`pnpm db:seed`); đơn vị chi do kế toán thêm.
- Chưa có: cột "Mức lương đóng BHXH" khác mức lương (lưu được ở hồ sơ, chưa dùng để tính), cột "Tết" 3 ngày của mẫu (dùng ngày lễ hệ số ở bảng `holidays`), cột chưa rõ nghĩa ở cuối mẫu (100.000/300.000 trên một số dòng).

## Chưa làm / cần khách

- Thuế TNCN; thưởng thi đua (`commendations.amount`) vào bảng lương.
- Đối chiếu phải thu/thực thu với sổ kế toán bằng dữ liệu thật (phải thu theo tháng đã có, xem PROGRESS).
- Bộ KPI 100 điểm đã có điểm, xếp loại, giải trình; trọng số là đề xuất chờ khách xác nhận.
- Nhập mức lương hàng loạt từ Excel.
