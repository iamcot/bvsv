# API chấm công (P2-03, P2-04 phần API, P2-05, P2-06, P3-06 phần API)

Mọi endpoint dưới `/api`, cần đăng nhập. Mã lỗi nghiệp vụ nằm ở `body.code` (HTTP 422 nếu không nói khác).

## Ảnh

`POST /api/uploads/attendance-photo` (quyền `attendance.write`): thân thô `image/jpeg` hoặc `image/png`, tối đa 2 MB, kiểm chữ ký tệp. Trả `{ photoKey }` dạng `attendance/<yyyy-mm>/<userId>/<random>.jpg`. Khóa chỉ dùng được bởi người tải. Lưu qua lớp `storage`: `STORAGE_DRIVER=local` (`STORAGE_DIR`) hoặc `s3` (`S3_BUCKET`, `S3_PREFIX`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`; driver s3 chưa thử với bucket thật).

## Ghi lượt chấm

`POST /api/attendance/events` → 201 (mới) hoặc 200 (`duplicate: true`, gửi lại cùng `idempotencyKey`).

```
{ idempotencyKey, method: "qr"|"manual"|"remote", kind: "in"|"out", siteId,
  employeeId? | qrToken?, rosterEntryId?, lat?, lng?, gpsAccuracyM?, mockLocation?,
  photoKey?, note?, offline?, deviceAt?, deviceMonotonicMs?, deviceId?, callAt? }
```

Quy tắc (kiểm ở server, trong transaction có khóa hàng nhân viên):

- **Giờ chấm là giờ máy chủ.** Chỉ khi `offline: true` mới dùng `deviceAt` (không được ở tương lai quá 2 phút, không quá 7 ngày); lượt đó gắn cờ `offline`, `device_time`. Chưa có kiểm tra lệch giờ bằng đồng hồ đơn điệu (P2-07).
- Người chấm cần `attendance.write` (QR/chọn tay) hoặc `attendance.remote` (từ xa). Mục tiêu và nhân viên phải trong phạm vi (có tính điều động đang hiệu lực tại thời điểm chấm).
- Nhân viên phải `active`; thẻ QR cũ sau khi nghỉ việc không tìm thấy nhân viên (token đã đổi).
- Chọn ca: lịch ca `planned` của nhân viên quanh thời điểm chấm, nằm trong **khung chấm vào/ra** của mẫu ca. Mã lỗi: `no_roster`, `out_of_window`, `locked` (quá `end + lock_after_min` hoặc ngày đã khóa), `no_checkin`, `already_checked_in`/`already_checked_out` (409), `overlap` (409, còn ca khác chưa ra), `wrong_site`.
- **QR**: bắt buộc `photoKey` + GPS trong bán kính mục tiêu (`out_of_geofence`). **Chọn tay**: bắt buộc lý do ≥ 5 ký tự, GPS trong bán kính, tối đa `MANUAL_PUNCH_MONTHLY_CAP` (mặc định 20) lượt/người chấm/tháng (429 `manual_cap_reached`); lượt gắn cờ `manual`. **Từ xa**: chỉ mục tiêu chốt lẻ, ghi chú cuộc gọi ≥ 5 ký tự, không cần GPS, gắn cờ `remote`, lưu `callAt`.
- Mục tiêu chưa có tọa độ: bỏ kiểm geofence, gắn cờ `site_no_geo`. GPS sai số > 200 m gắn cờ `gps_inaccurate`; `mockLocation` gắn cờ `mock_gps` (chưa từ chối).
- Sau khi ghi, công ngày của ca được tính lại (`attendance_days`).
- `attendance_events` chỉ INSERT (trigger MySQL từ chối UPDATE/DELETE, có test).

`POST /api/attendance/events/:id/void` `{ reason }`: hủy lượt vào/ra (chấm nhầm) **trước khi khóa** bằng sự kiện `void`; idempotent. Sau khóa phải dùng đơn giải trình.

`GET /api/attendance/history?workDate=` lịch sử chấm của chính người dùng trong ngày.

## Bảng ca hiện tại (có định biên)

`GET /api/attendance/sites/:siteId/board[?workDate&shiftTemplateId]`: không tham số = các ca đang trong khung (từ 1 giờ trước khung vào đến giờ khóa). Mỗi ca trả khung giờ, `canCheckIn/canCheckOut/locked`, danh sách vị trí `{ postId, name, required (định biên), rostered, checkedIn, checkedOut, gap }` và danh sách người `{ rosterEntryId, employeeId, fullName, postId, state: not_in|in|out, inAt, outAt }`. Định biên lấy từ `post_requirements` theo thứ trong tuần và khoảng ngày; vị trí chưa cấu hình `required: null`.

## Quyết định giả định (chủ dự án xác nhận nếu muốn khác)

- Dung sai đi muộn/về sớm 5 phút (`DEFAULT_TOLERANCE_MIN`). Công quy đổi = công của mẫu ca × min(1, giờ làm thực / giờ tính công).
- Ca qua đêm thuộc ngày bắt đầu; giờ đêm 22:00–06:00.
- Chọn tay không cho nhập giờ khác: vẫn lấy giờ máy chủ, chỉ lý do + hạn mức.
- Hạn mức chọn tay tính theo người chấm (cán bộ), không theo nhân viên được chấm.
