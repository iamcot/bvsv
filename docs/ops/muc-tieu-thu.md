# Mục tiêu thử

Cho phép thử hệ thống ngay trên máy chủ chạy thật mà không làm bẩn số liệu: quản trị chọn một mục tiêu làm **mục tiêu thử**. Mọi dữ liệu phát sinh tại mục tiêu đó, kể cả do nhân viên thật thao tác (chấm công, xếp ca, điều động, đơn giải trình/nghỉ/đổi ca, cảnh báo, bàn giao ca, nghiệm thu, kiểm tra, phản ánh, sự cố, khen thưởng, chi phí), đều là dữ liệu thử. Bấm một nút để xóa sạch; xóa xong mới tắt được chế độ thử và mục tiêu trở lại bình thường.

Khác với nút "Xóa dữ liệu thử" toàn cục ở trang Sao lưu (`ALLOW_TEST_RESET=1`, xóa **mọi** mục tiêu, dùng cho máy demo): nút này chỉ xóa theo từng mục tiêu thử và chạy được trên máy chủ thật.

## Cách dùng

Trên trang có **một nút duy nhất** "Xóa dữ liệu thử" (gõ XOA, `POST /admin/test-data/purge`): sao lưu một lần rồi xóa dữ liệu của mọi mục tiêu thử và mọi nhân viên thử. Các endpoint xóa riêng từng mục tiêu/nhân viên vẫn có ở API nhưng giao diện không dùng. Các bước dưới đây mô tả từng phần.

Trang `/quan-tri/muc-tieu-thu` (menu Quản trị hệ thống, chỉ quyền `backup.manage`, tức quản trị hệ thống):

1. Gõ tên hoặc mã mục tiêu, bấm **Bật chế độ thử**. Mục tiêu hiện nhãn "Thử" ở trang Khách hàng & mục tiêu.
2. Cán bộ và nhân viên thao tác bình thường tại mục tiêu đó (bảng trực, chấm công, lịch ca, điều động...).
3. Xong, bấm **Xóa dữ liệu thử**, gõ mã mục tiêu để xác nhận. Hệ thống sao lưu (`scripts/backup.sh --tag pre-reset`) rồi xóa; lỗi sao lưu thì không xóa gì.
4. Bấm **Tắt chế độ thử**. Không tắt được khi còn dữ liệu thử (tránh dữ liệu thử lẫn vào báo cáo thật). Cờ là của mục tiêu, nên dữ liệu sinh ra lúc cờ bật luôn là thử, không có chuyện "thử" nằm lại sau khi tắt.

## Loại khỏi báo cáo thế nào

- Màn vận hành (bảng trực, chấm công, lịch ca, điều động, cảnh báo, hộp thư) vẫn thấy mục tiêu thử để thao tác được.
- Các controller tổng hợp dùng `@ExcludeTestData()` (`apps/api/src/test-sites/exclude-test.ts`): báo cáo (`/reports`, `/report-tables`), KPI chi nhánh, bảng lương và tài chính (`PayrollController`), phải thu, báo cáo hợp đồng. Bộ chặn thay `scope.siteIds` bằng bản đã bỏ mục tiêu thử trước khi service chạy, nên mọi báo cáo theo mục tiêu/chi nhánh tự bỏ qua; không sửa từng báo cáo. Quản trị thêm `?includeTest=1` để xem cả dữ liệu thử.
- Công theo nhân viên (`PayrollService.gatherWork`, kiểm tra còn ngày công chưa khóa khi duyệt bảng lương) bỏ công ngày thuộc mục tiêu thử.
- Màn hình mới tổng hợp theo mục tiêu/nhân viên/chi nhánh phải dùng `@ExcludeTestData()` hoặc lọc `site: { isTest: false }`.

## Chế độ kiểm thử toàn app: mục tiêu thật im lặng

Khi có ít nhất một mục tiêu thử đang bật, hệ thống chỉ tạo và gửi cảnh báo/thông báo của **mục tiêu thử** (`packages/core/src/alerts.ts`: `testModeSites`, `alertsAllowed`). Mục tiêu thật không bị tạo cảnh báo thủng vị trí, thiếu check-out, cảnh báo phụ (ngoài vùng, chấm trùng, chọn tay nhiều, nghi bỏ việc), và `notify` bỏ qua mọi thông báo có `siteId` của mục tiêu thật (cả chuông và Web Push). Tắt hết mục tiêu thử thì mọi thứ chạy lại như thường. Trạng thái nhớ 5 giây. Chỉ tính mục tiêu thử, không tính nhân viên thử.

## Xóa gì, giữ gì

Xóa theo `site_id` (hoặc ca của mục tiêu): lượt chấm công, công ngày, đơn giải trình/nghỉ/đổi ca gắn ca của mục tiêu (kèm lượt duyệt), cảnh báo, bàn giao ca, lệnh điều động tới/từ mục tiêu, lịch ca, biên bản nghiệm thu, phiếu kiểm tra và vi phạm, phản ánh, sự cố, khen thưởng, chi phí mục tiêu; ảnh trên storage kèm theo (ảnh chấm công, minh chứng nghiệm thu, ảnh kiểm tra). Giữ: mục tiêu, vị trí, định biên, cán bộ được giao, nhân viên biên chế, hợp đồng và dòng hợp đồng, nhật ký vết (`audit_logs` chuỗi băm, có thêm bản ghi `test_site.enable|disable|purge`). Bảng lương đã chạy là dữ liệu cộng gộp theo đơn vị, không xóa: vì công thử không được tính từ đầu nên không lẫn.

## Trigger chống xóa

Migration `20261212910000_test_sites` thêm `sites.is_test` và tạo lại trigger `attendance_events_no_delete`: chỉ cho xóa khi mục tiêu của lượt chấm có `is_test = 1`; mục tiêu thật vẫn bị chặn. Máy chủ bật binlog có thể cần `SET GLOBAL log_bin_trust_function_creators = 1;` (xem imac-demo-setup.md).

## Nhân viên thử (xóa theo người)

Cho người tham gia thử nghiệm (nhân sự/tài khoản tạo riêng để thử, **không bật cho nhân viên thật**, vì xóa theo người xóa cả phần thật). Cùng trang `/quan-tri/muc-tieu-thu`, khối "Nhân viên thử": tìm tên, "Đánh dấu nhân viên thử"; "Xóa dữ liệu thử" (gõ XOA, sao lưu trước) xóa theo `employee_id`: lượt chấm công (và ảnh), công ngày, đơn giải trình/nghỉ/đổi ca kèm lượt duyệt, cảnh báo, lệnh điều động, lịch ca, thông báo của tài khoản. Giữ hồ sơ nhân viên, tài khoản, nhật ký vết. Không tắt cờ khi còn dữ liệu. Cột `employees.is_test` (migration `20261212930000_test_employees`, trigger chống xóa nới cho mục tiêu thử hoặc nhân viên thử). Bảng lương bỏ nhân viên thử. **Báo cáo theo mục tiêu/chi nhánh chưa bỏ công của nhân viên thử** (chỉ bỏ theo mục tiêu thử): xóa dữ liệu thử trước khi xem báo cáo thật.

## Chưa làm

Dữ liệu không gắn mục tiêu (thông báo, đơn nghỉ phép không gắn ca) không xóa theo mục tiêu thử; dùng nhân viên thử cho phần này. Chưa có cờ thử theo từng bản ghi (cách này đổi lấy việc không cho tắt cờ khi còn dữ liệu).
