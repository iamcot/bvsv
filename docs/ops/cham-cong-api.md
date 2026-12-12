# API chấm công (P2-03, P2-04 phần API, P2-05, P2-06, P3-06 phần API)

Mọi endpoint dưới `/api`, cần đăng nhập. Mã lỗi nghiệp vụ nằm ở `body.code` (HTTP 422 nếu không nói khác).

## Ảnh

`POST /api/uploads/attendance-photo` (quyền `attendance.write`): thân thô `image/jpeg` hoặc `image/png`, tối đa 2 MB, kiểm chữ ký tệp. Trả `{ photoKey }` dạng `attendance/<yyyy-mm>/<userId>/<random>.jpg`. Khóa chỉ dùng được bởi người tải. Lưu qua lớp `storage`: `STORAGE_DRIVER=local` (`STORAGE_DIR`) hoặc `s3` (`S3_BUCKET`, `S3_PREFIX`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`; driver s3 chưa thử với bucket thật).

## Ghi lượt chấm

`POST /api/attendance/events` → 201 (mới) hoặc 200 (`duplicate: true`, gửi lại cùng `idempotencyKey`).

```
{ idempotencyKey, method: "qr"|"manual"|"face"|"remote", kind: "in"|"out", siteId,
  employeeId? | qrToken?, rosterEntryId?, lat?, lng?, gpsAccuracyM?, mockLocation?,
  photoKey?, note?, offline?, deviceAt?, deviceMonotonicMs?, deviceId?, callAt? }
```

Quy tắc (kiểm ở server, trong transaction có khóa hàng nhân viên):

- **Giờ chấm là giờ máy chủ.** Chỉ khi `offline: true` mới dùng `deviceAt` (không được ở tương lai quá 2 phút, không quá 7 ngày); lượt đó gắn cờ `offline`, `device_time`. Chưa có kiểm tra lệch giờ bằng đồng hồ đơn điệu (P2-07).
- Người chấm cần `attendance.write` (QR/chọn tay) hoặc `attendance.remote` (từ xa). Mục tiêu và nhân viên phải trong phạm vi (có tính điều động đang hiệu lực tại thời điểm chấm).
- Nhân viên phải `active`; thẻ QR cũ sau khi nghỉ việc không tìm thấy nhân viên (token đã đổi).
- Chọn ca: lịch ca `planned` của nhân viên quanh thời điểm chấm, nằm trong **khung chấm vào/ra** của mẫu ca. Mã lỗi: `no_roster`, `out_of_window`, `locked` (quá `end + lock_after_min` hoặc ngày đã khóa), `no_checkin`, `already_checked_in`/`already_checked_out` (409), `overlap` (409, còn ca khác chưa ra), `wrong_site`.
- **QR**: bắt buộc `photoKey` + GPS. **Khuôn mặt** (`face`): bắt buộc `employeeId` + `photoKey` + GPS; chưa có dịch vụ so khớp nên lượt gắn cờ `face`, `face_unverified` để hậu kiểm. **Chọn tay**: cần GPS; gắn cờ `manual`. Chọn tay **không bắt lý do** (quyết định 11/12/2026). Chọn tay theo lịch (có `rosterEntryId`, cán bộ xác nhận có mặt trên trang trực ca) không tính hạn mức; chọn tay tự do (không `rosterEntryId`) gắn thêm cờ `manual_adhoc` và tính hạn mức `manualPunchMonthlyCap` lượt/người chấm/tháng (429 `manual_cap_reached`).
- **Ngoài bán kính không còn bị từ chối** (quyết định 11/12/2026): lượt vẫn ghi, gắn cờ `out_of_geofence`, lưu `flags.distanceM` và `flags.radiusM`, mở cảnh báo `out_of_geofence` cấp 2 (hành chính chi nhánh) với `expected` = bán kính cấu hình, `actual` = khoảng cách (mét). Cảnh báo này không leo thang tiếp. **Từ xa**: chỉ mục tiêu chốt lẻ, ghi chú cuộc gọi ≥ 5 ký tự, không cần GPS, gắn cờ `remote`, lưu `callAt`.
- **Người đến do điều động/trực thay** (`roster_entries.source` = `dispatch`/`swap`): chấm vào lúc tới, từ đầu khung vào tới hết ca (`endAt`), không tính đi muộn (quyết định 11/12/2026). Bảng ca trả `canCheckIn`, `arrival` cho từng người.
- Mục tiêu chưa có tọa độ: bỏ kiểm geofence, gắn cờ `site_no_geo`. GPS sai số > 200 m gắn cờ `gps_inaccurate`; `mockLocation` gắn cờ `mock_gps` (chưa từ chối).
- Sau khi ghi, công ngày của ca được tính lại (`attendance_days`).
- `attendance_events` chỉ INSERT (trigger MySQL từ chối UPDATE/DELETE, có test).

`POST /api/attendance/events/:id/void` `{ reason }`: hủy lượt vào/ra (chấm nhầm) **trước khi khóa** bằng sự kiện `void`; idempotent. Sau khóa phải dùng đơn giải trình.

`GET /api/attendance/history?workDate=` lịch sử chấm của chính người dùng trong ngày.

## Bảng ca hiện tại (có định biên)

`GET /api/attendance/sites/:siteId/board[?workDate&shiftTemplateId]`: không tham số = các ca đang trong khung (từ 1 giờ trước khung vào đến giờ khóa). Mỗi ca trả khung giờ, `canCheckIn/canCheckOut/locked`, danh sách vị trí `{ postId, name, required (định biên), rostered, checkedIn, checkedOut, gap }` và `unrostered` = biên chế của mục tiêu (assignments còn hiệu lực, nhân viên đang làm) chưa có lịch ca đó ở bất kỳ mục tiêu nào, để trang trực ca gợi ý "Xếp vào ca" (cần `roster.write`, gọi `POST /api/roster`); danh sách người `{ rosterEntryId, employeeId, fullName, postId, source, dispatch: { id, status, fromSiteName } | null, absence, absenceNote, hasPhoto, outOfRangeM, state: not_in|in|out, inAt, outAt }`. `site` có thêm `lat`, `lng`, `radiusM` để trang trực ca cảnh báo khi điện thoại ở xa. `outOfRangeM` = khoảng cách (m) khi lượt vào/ra ở ngoài bán kính (giao diện hiện dấu ⚠), null nếu trong bán kính. Ca đã đổi người (`absence: swapped`) vẫn trả về nhưng không tính vào định biên. Định biên lấy từ `post_requirements` theo thứ trong tuần và khoảng ngày; vị trí chưa cấu hình `required: null`.

## Báo nghỉ, đổi ca, ảnh nhân viên (trang trực ca)

Quyền `attendance.write`, trong phạm vi mục tiêu; chỉ khi ca **chưa khóa** và **chưa có lượt chấm hiệu lực** (`locked`, `has_punches`). Ghi nhật ký vết.

- `POST /api/attendance/roster/:id/absence` `{ kind: "leave"|"absent", note? }`: báo nghỉ có phép / không phép. Ca vẫn `planned` (định biên vẫn báo thiếu để điều người). Nghỉ có phép mà không chấm thì công ngày là `leave` thay vì `absent`.
- `DELETE /api/attendance/roster/:id/absence`: bỏ báo nghỉ (báo nhầm).
- `POST /api/attendance/roster/:id/swap` `{ employeeId, note? }`: người khác trực thay. Ca gốc `cancelled` + `absence: swapped`; người thay nhận ca cùng ngày/ca/vị trí, `source: swap`. Người thay phải trong phạm vi, đang làm việc, chưa có lịch ca đó (409 `already_rostered`). Người ngoài phạm vi thì dùng điều động.
- `POST /api/attendance/roster/:id/release` `{ note? }`: trả người điều động dư về (ca `source: dispatch`, chưa chấm). Lệnh điều động `cancelled`, lịch ca về mục tiêu cũ (hoặc hủy nếu không có), lệnh được bỏ khỏi yêu cầu xin người bù / cảnh báo thủng vị trí (mở lại "đang xử lý"). Nhật ký `dispatch.release`.
- Chấm vào (`POST /api/attendance/events`) nhận thêm `postId?`: ca chưa có vị trí gác (thường là người điều động tới) được gán vị trí này (phải thuộc mục tiêu, 422 `post_invalid`). Mục tiêu chỉ có một vị trí gác thì tự gán vị trí đó (bảng ca cũng tính người chưa gán vị trí cho vị trí duy nhất). Sau mỗi lượt chấm, cảnh báo thủng vị trí của mục tiêu được tính lại ngay (đủ người thì tự đóng), không chờ worker.
- `POST /api/attendance/sites/:siteId/photos/:employeeId` (thân thô `image/jpeg|png`, ≤ 3 MB): cán bộ/chỉ huy chụp và cập nhật ảnh hồ sơ cho người có lịch quanh hôm nay hoặc đang biên chế tại mục tiêu (trong phạm vi), 404 nếu không. Thay `persons.photo_key`, nhật ký `employee.photo` (`via: field`). Trang trực ca: Xem hồ sơ → "Chụp ảnh hồ sơ" (camera sau).
- `GET /api/attendance/sites/:siteId/photos/:employeeId`: ảnh hồ sơ (`persons.photo_key`) của người có lịch tại mục tiêu quanh hôm nay; 404 khi chưa có ảnh. Ghi nhật ký truy cập.

## Xin người bù (chỉ huy mục tiêu)

`POST /api/alerts/staff-requests` `{ siteId, workDate, shiftTemplateId, headcount, reason }` (quyền `attendance.write`, mục tiêu trong phạm vi): chỉ huy mục tiêu không có quyền điều động gửi yêu cầu bù người. Tạo cảnh báo `staff_request` (`expected` = số người cần, `note` = lý do, `createdBy`), báo ngay trong ứng dụng cho cán bộ phụ trách mục tiêu (cấp 1) và hành chính chi nhánh (cấp 2); không ai nhận thì leo thang như cảnh báo khác. Mỗi ca/ngày/mục tiêu chỉ một yêu cầu đang mở (409 `already_requested`). Người có `alerts.resolve` xử lý: tạo lệnh điều động (link điền sẵn) rồi gắn lệnh (`POST /alerts/:id/reassign`, mở từ cảnh báo thì tự gắn). Gắn tối đa đúng số người đã xin (409 `over_requested`), đủ thì tự đóng; `resolution.dispatchIds` lưu các lệnh. **Lệnh tạo bằng `POST /api/dispatches` cho cùng mục tiêu/ngày/ca tự gắn vào yêu cầu** (không cần đi từ cảnh báo); đã đủ người thì lệnh mới bị từ chối 409 `over_requested`. Lệnh cũng tự gắn vào cảnh báo thủng vị trí đang mở của ca đó (lệnh có `postId` thì chỉ vị trí đó; không có thì vị trí thiếu đầu tiên và gán luôn vị trí cho người được điều), đủ lệnh bù thì cảnh báo chuyển "đã xử lý". Hủy lệnh hoặc trả về thì bỏ lệnh khỏi cảnh báo và mở lại. Bảng ca trả `staffRequest { status, expected, assigned }` cho từng ca để trang trực ca hiện trạng thái thay vì nút tạo. Migration `20261211170000_staff_request`.

## Quyết định giả định (chủ dự án xác nhận nếu muốn khác)

- Dung sai đi muộn/về sớm 5 phút (`DEFAULT_TOLERANCE_MIN`). Công quy đổi = công của mẫu ca × min(1, giờ làm thực / giờ tính công).
- Ca qua đêm thuộc ngày bắt đầu; giờ đêm 22:00–06:00.
- Chọn tay không cho nhập giờ khác: vẫn lấy giờ máy chủ, chỉ lý do + hạn mức.
- Hạn mức chọn tay tính theo người chấm (cán bộ), không theo nhân viên được chấm.

## Điều động đột xuất (F-33, F-34)

- `POST /api/dispatches` `{ employeeId | qrToken, toSiteId, workDate, shiftTemplateId, postId?, reason }` (quyền `dispatch.write`; mục tiêu nhận phải trong phạm vi của người tạo).
  - Người **trong phạm vi của người tạo** (cùng quản lý): `status: "active"`, có hiệu lực ngay.
  - Người **của cán bộ/chi nhánh khác hoặc ngoài danh sách**: `status: "draft"` (`pendingConfirmation: true`), chỉ lộ họ tên cho người tạo.
  - Cả hai trường hợp, lịch ca của người đó (nếu có) **chuyển sang mục tiêu nhận ngay** (`roster_entries.source = dispatch`, `fromSiteId` ghi mục tiêu cũ), nên chấm tại chỗ được; với lệnh nháp, `POST /attendance/events` cho phép chính người tạo lệnh chấm người đó.
- `GET /api/dispatches?view=incoming|outgoing|to_confirm&status=` (hiện cho người liên quan: tạo lệnh, bên nhận, bên quản lý người được điều).
- `POST /api/dispatches/:id/confirm`: bên quản lý người được điều (có người đó trong phạm vi hoặc mục tiêu nguồn trong phạm vi), không phải người tạo lệnh; `draft → active`.
- `POST /api/dispatches/:id/cancel`: từ chối/hủy khi **chưa có lượt chấm** (đã chấm → 409 `has_punches`, dùng đơn giải trình); trả lịch ca về mục tiêu cũ (vị trí gác cũ không khôi phục, gán lại thủ công).
- `replacesEmployeeId?` khi tạo: nhân sự được thay (chỉ để in trong lệnh); sửa sau bằng `PATCH /api/dispatches/:id { replacesEmployeeId | null }`.

- `GET /api/dispatches/candidates?toSiteId&workDate&shiftTemplateId?&unitId?&q?&radiusKm?&onlyFree=true|false&limit=200` (`dispatch.write`, mục tiêu nhận trong phạm vi): gợi ý người điều động trong phạm vi người dùng. Thứ tự: rảnh → bận → đã bị điều; trong mỗi nhóm: đang biên chế ở mục tiêu cách mục tiêu cần người ≤ `radiusKm` (mặc định quy tắc `dispatchRadiusKm` = 30 km, đường chim bay theo tọa độ mục tiêu) → cùng chi nhánh → cùng miền → nơi khác; rồi gần hơn trước. Hàm xếp hạng thuần `rankCandidates` ở `packages/shared`. Web: Điều động → Tìm người.

### Lệnh điều động nhân sự (xem trực tuyến, PDF in ký)

Theo mẫu "Lệnh điều động nhân sự" của công ty. Không gửi mail từ hệ thống: in ra, ký, đóng dấu rồi người dùng tự gửi khách (chủ dự án chốt 11/12/2026).

- `GET /api/dispatches/:id/letter` (`dispatch.write`, cùng phạm vi thấy lệnh như danh sách): dữ liệu lệnh + `model` đã dựng sẵn (dùng chung `dispatchLetterModel` ở `packages/shared` cho bản xem web và PDF), `filename` gợi ý `LDD.NV <Họ tên>_<Mục tiêu>_Ngày dd.mm.yyyy.pdf`.
- `GET /api/dispatches/:id/letter.pdf`: PDF A4 (pdfkit, font Tinos cùng số đo Times New Roman). Lệnh đã hủy → 409.
- `GET /api/dispatches/:id/photo`: ảnh chân dung của người được điều động (nếu có).
- Lệnh in **số CCCD và địa chỉ thường trú đầy đủ**: chỉ người có `people.sensitive.read` thấy bản đầy đủ (mỗi lần xem/xuất ghi `access_logs`, `entity=dispatch, field=letter`); người khác thấy bản che (`full: false`), kể cả trong PDF.
- Ngày ký = ngày tạo lệnh (giờ VN); ca trực lấy từ mẫu ca của lịch ca gắn lệnh. Khối ký chỉ in tên công ty (chức vụ, chữ ký, họ tên nằm trên dấu khi ký tay). Chưa tải logo thì dùng logo hệ thống (`apps/api/assets/letter-logo.png`).
- Cấu hình mẫu (`settings.dispatch_letter`): `GET /api/dispatches/letter-settings` (`dispatch.write`), `PUT` (`rules.write`) `{ companyName, place, website, basis[] }`; logo `POST|DELETE|GET /api/dispatches/letter-settings/logo` (PNG/JPEG ≤ 1 MB). Web: Cấu hình quy tắc → Mẫu lệnh điều động.
- Hồ sơ nhân sự: `PATCH /api/employees/:id` nhận thêm `phone, dob, education, cccdIssuedAt, cccdIssuedPlace, permanentAddress` (địa chỉ cần `people.sensitive.read`, mã hóa cột, không ghi nguyên văn vào audit); ảnh `POST /api/employees/:id/photo` (thân thô JPEG/PNG ≤ 3 MB, `people.write`), `GET /api/employees/:id/photo`. Cột mới: `persons.education`, `dispatches.replaces_employee_id` (migration `20261211131700_dispatch_letter`).
- Web: `/quan-tri/dieu-dong/[id]` (bản xem giống trang A4, nút Mở PDF để in / Tải PDF, đổi người được thay); tạo lệnh xong tự mở trang này.
- Một ca chỉ có một lệnh còn hiệu lực; lệnh đã hủy được dùng lại.

## Khóa công tự động (F-50)

Worker (`apps/worker`, BullMQ) chạy `lock-due` mỗi phút gọi `lockDueDays` (`@bvsv/core`): ca nào đã quá `end + lock_after_min` mà công ngày chưa khóa thì tính lại lần cuối (ca không có lượt chấm → `absent`, thiếu ra → `missing_out`, công quy đổi 0) rồi đặt `attendance_days.locked_at`. Chạy lặp được. Từ lúc khóa, `POST /attendance/events` và `void` từ chối (`locked`); chỉ còn đơn giải trình đã duyệt. Quy tắc tính công cho `missing_out` (Q9) chưa chốt: hiện công = 0 và chờ giải trình.

## Đơn giải trình + duyệt nhiều cấp (F-51..F-53, F-55)

- `POST /api/requests` `{ employeeId, workDate, rosterEntryId?, type, proposed, reason, attachments? }` (quyền `requests.write`; nhân viên trong phạm vi). `type`: `forgot_in` (cần `proposed.inAt`), `forgot_out` (`outAt`), `other` (`inAt`/`outAt`), `wrong_person` (`voidEventId` của lượt chấm nhầm), `dispatch` (`siteId`, `shiftTemplateId`, `inAt`/`outAt`; sinh ca điều động khi duyệt). Giờ đề xuất phải trong khoảng ca ±6 giờ, vào < ra.
- Hạn lập đơn `REQUEST_MAX_AGE_DAYS` ngày sau ngày công (mặc định 3, Q10); kỳ công đã `closed` thì 409 `period_closed`; trùng đơn cùng loại đang chờ thì 409.
- Luồng duyệt: bảng `approval_flows` (`GET/POST/PUT /api/approval-flows`, quyền `rules.write`); mặc định `[hr_branch, hr_head nếu đơn lập quá 3 ngày sau ngày công]`. Người duyệt phải có vai trò trùng bước tại đơn vị của nhân viên hoặc đơn vị cha; `admin` duyệt thay mọi bước; người lập không tự duyệt.
- `GET /api/requests?view=mine|to_approve|all&status=`, `GET /api/requests/:id` (kèm `actions` = nhật ký duyệt từng bước và `adjustments` = sự kiện điều chỉnh sinh ra), `POST /api/requests/:id/approve|reject` (`requests.approve`; từ chối bắt buộc `note`), `POST /api/requests/:id/cancel` (người lập, khi đang chờ).
- Duyệt bước cuối: sinh sự kiện `adjust_in`/`adjust_out`/`void` (`method = adjust`, `request_id`), tính lại công ngày (ngày vẫn `locked_at`), ghi audit và thông báo `in_app` cho người lập, trong cùng transaction với quyết định.

## Xin nghỉ phép và đổi ca (đơn, duyệt nhiều cấp)

- Dùng chung bảng `correction_requests` và luồng duyệt của đơn giải trình, thêm loại `leave` (nghỉ phép `work_date`..`to_date`, tối đa 31 ngày, từ hôm nay trở đi) và `swap` (đổi ca: `roster_entry_id` = ca cần đổi, `proposed.toEmployeeId` = người trực thay, `proposed.backRosterEntryId` = ca của người đó mà nhân viên trực bù, tùy chọn). Migration `20261211200000_leave_swap_requests` (thêm `to_date`, `outcome`).
- Người lập: cán bộ có `requests.write` lập **thay cho nhân viên** trong phạm vi, hoặc cho **chính mình** (tài khoản gắn `users.employee_id`, kể cả khi nhân viên đó ngoài phạm vi). Nhân viên không tự thao tác.
- Duyệt bước cuối (`schedule.ts`): nghỉ phép = mọi ca `planned` trong khoảng thành `absence = leave` (P trên bảng công, ca vẫn trong lịch để định biên báo thiếu); ca chưa kết thúc mở yêu cầu bù người `staff_request` ở trạng thái đã nhận (không leo thang), trùng yêu cầu đang mở thì cộng thêm 1 người. Đổi ca = như "Đổi ca" ở trang trực ca (ca gốc `cancelled` + `swapped`, người thay nhận ca `source = swap`); lỗi (người thay đã có ca, ca đã khóa/đã chấm) thì cả lần duyệt hoàn tác (409). Ca đã khóa/đã có lượt chấm trong khoảng nghỉ bị bỏ qua, ghi trong `outcome`.
- Ca xếp sau (Phân ca, nhập Excel, chép tháng) vào ngày đã duyệt nghỉ tự thành P; tự xếp ca không chọn người đang nghỉ.
- Thông báo `roster_changed` (chuông + Web Push) tới cán bộ phụ trách mục tiêu (cấp 1), hành chính chi nhánh (cấp 2) và tài khoản của người trực thay.
- `GET /staff/mine?siteId&days` (quyền `roster.read`): "Nhân viên của tôi" = biên chế tại mục tiêu trong phạm vi + chính mình, lịch ca 14 ngày, đơn nghỉ/đổi ca đang chờ. Không trả CCCD/mã.
- Web điểm danh: tab **Thao tác** (`/thao-tac?tab=nghi|doi-ca|don|dieu-dong|canh-bao&emp=`) gom Xin nghỉ, Đổi ca, Đơn, Điều động, Cảnh báo (đường cũ `/don`, `/dieu-dong`, `/canh-bao` chuyển về đây); tab **Nhân viên** (`/nhan-vien`). Lưới trực ca chỉ còn người đã xếp vào ca.

## Bảng công và kỳ công (F-54, F-55, P2-12 phần API)

- `GET /api/timesheet?from&to&orgUnitId&siteId&q&page&pageSize` (quyền `timesheet.read`): lưới nhân viên × ngày cho **khoảng ngày tùy ý** (tối đa 63 ngày). Mỗi ô là danh sách ca trong ngày `{ shift, status, workUnits, workedMinutes, nightMinutes, lateMinutes, earlyMinutes, locked }`; ca đã xếp nhưng chưa có công ngày hiện `pending`. Kèm `totals` mỗi người (công quy đổi, phút làm, phút đêm, số lần muộn/vắng/thiếu chấm) và `holidays` trong khoảng. Thấy công nếu mục tiêu trong phạm vi hoặc nhân viên trong phạm vi. Mã nhân viên (CCCD) che nếu thiếu `people.sensitive.read`.
- `GET /api/timesheet/trail?employeeId&workDate`: nhật ký vết 1 ngày công: từng ca, các sự kiện (ai chấm, bằng cách nào, hủy hay không, có ảnh không), công ngày, các đơn giải trình và từng bước duyệt.
- Kỳ công: `GET/POST /api/timesheet/periods` (tạo cần `timesheet.close`, đơn vị trong phạm vi, không trùng khoảng ngày), `GET .../:id/blockers`, `POST .../:id/draft-close` (mọi ca trong kỳ phải đã khóa), `POST .../:id/reopen` (chỉ từ chốt nháp), `POST .../:id/close` (chốt chính thức: không còn ca chưa khóa, không còn đơn chờ; gắn `period_id` vào công ngày). Sau chốt chính thức không mở lại; đơn giải trình cho ngày thuộc kỳ đó bị từ chối (`period_closed`), điều chỉnh sang kỳ sau (truy lĩnh/truy thu tính ở khâu lương, Q13).
- Xuất Excel cho kế toán (P5) và ghi `period_id` cho kỳ chỉ chốt khi gọi `close` chưa làm.

## Cảnh báo thủng vị trí và leo thang (F-60, F-61)

- Worker chạy job `scan-alerts` mỗi phút (`@bvsv/core`: `scanPostGaps` → `scanMissingCheckout` → `escalateAlerts`, chạy lặp được, mỗi phút một lần).
- **Thủng vị trí**: với mỗi vị trí × ca × ngày có định biên (`post_requirements`, gộp nhiều dòng), từ `checkin_to + 1 phút` đến hết ca, đếm người đang có mặt tại vị trí (có lượt vào hoặc điều chỉnh vào hiệu lực, chưa có lượt ra; lượt đã hủy không tính). Thiếu → mở một cảnh báo `post_gap` (khóa duy nhất theo loại/mục tiêu/vị trí/ca/ngày nên quét lại không trùng) với `expected`, `actual`, `gapMinutes` cập nhật mỗi lần quét (phục vụ đối soát với khách). Đủ người trở lại (thường do đơn giải trình đã duyệt, vì quá khung giờ thì không chấm trực tiếp) → tự đóng `resolved` với `resolution.auto = true`. Cảnh báo đã đóng/bỏ qua thủ công không mở lại.
- **Thiếu check-out sau khóa**: ca `missing_out` đã khóa sinh cảnh báo `missing_checkout` (mỗi người/ca một cảnh báo), chờ đơn giải trình.
- **Leo thang**: cấp 1 = cán bộ được giao mục tiêu (`user_sites` hiệu lực); sau 15 phút chưa ai nhận → cấp 2 = `hr_branch` tại đơn vị của mục tiêu hoặc đơn vị cha; sau 30 phút → cấp 3 = `hr_head`/`leadership`. Mỗi lần lên cấp tạo thông báo `in_app` cho người nhận cấp đó (`escalateAlerts(db, now, { level2AfterMin, level3AfterMin })`, mặc định 15/30). Cảnh báo đã nhận (`acknowledged`) thì ngừng leo thang.
- API (theo phạm vi mục tiêu; ngoài phạm vi 404): `GET /api/alerts?status&kind&siteId&active=true&page&pageSize` (`alerts.read`), `GET /api/alerts/:id`, `POST /api/alerts/:id/ack` (đang mở → `acknowledged`, nhận lần hai 409), `POST /api/alerts/:id/reassign { dispatchId }` (lệnh điều động tới đúng mục tiêu, tạo qua `POST /dispatches`; đóng cảnh báo kèm liên kết), `POST /api/alerts/:id/close { reason, dismiss? }` (lý do bắt buộc; `dismiss: true` → `dismissed`). Ack/reassign/close cần `alerts.resolve` và đều ghi audit.
- Thông báo trong ứng dụng: `GET /api/notifications?unread=true`, `POST /api/notifications/:id/read` (chỉ của chính mình). Đẩy push/Zalo là phần sau (kênh `push`, `zalo` chưa nối).
- Chưa làm: các loại cảnh báo phụ `double_checkin`, `out_of_geofence`, `officer_manual_heavy`, `abandon_suspect` (enum đã có), cấu hình ngưỡng leo thang theo khách hàng (hiện mặc định trong mã), và giao diện quản lý ngưỡng.

## Thông báo: chuông trong ứng dụng + Web Push (F-60, P2-13)

- Mọi thông báo đi qua `notify(db, userIds, payload)` (`@bvsv/core`): thêm tên mục tiêu/ca/nhân viên vào payload (`enrichNotice`), ghi một dòng `notifications` kênh `in_app` cho mỗi người, rồi đẩy Web Push (không chờ, không ném lỗi) tới các máy người đó đã bật (`push_subscriptions`, migration `20261211180000_push_subscriptions`). Chữ hiện ở chuông và trên máy dựng chung bằng `describeNotice` (`@bvsv/shared`, có test), link theo giao diện máy đã bật (`field` → `/canh-bao`, `/don`; `admin` → `/quan-tri/canh-bao`, `/quan-tri/don-giai-trinh`).
- Đang báo: thủng vị trí (cấp 1), thiếu chấm ra (cấp 1), leo thang 15/30 phút (cấp 2/3, cùng `tag` nên trên máy thay dòng cũ), xin người bù (cấp 1 + 2), **chấm ngoài bán kính** (hành chính chi nhánh, cấp 2), **đơn chờ duyệt** (người có đúng vai trò của bước tại đơn vị nhân viên hoặc cấp trên; không có ai thì quản trị; không báo người lập), đơn đã duyệt/từ chối (người lập).
- API (ai đăng nhập cũng dùng, không cần quyền cảnh báo): `GET /api/notifications?unread&limit`, `GET /api/notifications/unread-count`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`; `GET /api/push/config` (`{enabled, publicKey}`), `POST /api/push/status {endpoint?}`, `POST /api/push/subscribe {endpoint, keys{p256dh,auth}, app: field|admin}` (endpoint đã có thì chuyển sang tài khoản đang bật), `POST /api/push/unsubscribe {endpoint}`, `POST /api/push/test` (gửi thử tới mọi máy của chính mình).
- Máy hết hạn (404/410) bị xóa; lỗi khác tăng `fail_count`, 10 lần liên tiếp thì xóa. Khóa VAPID ở `.env` (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`); trống = chỉ có chuông.
- Web: chuông dùng chung (`components/notification-bell.tsx`) ở header trang điểm danh `/` và `/quan-tri`: số chưa đọc (30 giây/lần, khi quay lại tab, và ngay khi có push), danh sách 30 dòng gần nhất, bấm mở đúng trang; dòng "Bật thông báo trên máy này" + "Gửi thử". PWA: `app/manifest.ts`, `public/sw.js` (hiện thông báo, bấm mở/đưa tab về trang), biểu tượng ở `public/icons/`. Đăng xuất thì tắt push của máy đó.
- Chưa có: Zalo ZNS/SMS (P4-05, chờ Q11), realtime SSE (vẫn tải lại theo chu kỳ).

## Báo cáo tổng quan (một phần P5-03/P5-05, chỉ xem trên web)

- `GET /reports/summary?from&to[&orgUnitId][&siteId]` (quyền `reports.read`, tối đa 93 ngày). Chỉ tính mục tiêu trong `scope.siteIds`; `orgUnitId` là miền hoặc chi nhánh (lấy cả cây con); `siteId` ngoài phạm vi trả 404. Trả `totals`, `byDay`, `byBranch` (chi nhánh của mục tiêu), `bySite` (thiếu người nhiều nhất trước) và `options` (miền/chi nhánh, mục tiêu cho ô lọc, cũng theo phạm vi).
- Tỷ lệ đủ người tính theo **suất** = (mục tiêu, ca, ngày): định biên = tổng `headcount` các dòng định biên có hiệu lực vào thứ đó; có mặt = công ngày `ok`/`late`/`missing_in`/`missing_out`; đủ = min(có mặt, định biên) nên người dư ở suất này không bù cho suất khác. Chỉ tính tới hôm nay. Suất còn ca chưa chốt công (ca `planned` chưa có công ngày) không bị tính là "ca thiếu".
- Thủng vị trí = cảnh báo `post_gap` theo ngày công (số lần + `gap_minutes`); điều động = lệnh `active` tới mục tiêu, ngày theo giờ VN của `from_at`; xin người bù = cảnh báo `staff_request`; công = tổng `work_units` công ngày, kèm số vắng/muộn/phép/thiếu chấm.
- Phần tính thuần ở `apps/api/src/reports/summary.ts` (`summary.test.ts`), truy vấn gộp bằng `groupBy` ở `reports.service.ts`, test tích hợp `reports.int.test.ts`. Web: `/quan-tri/bao-cao` (`lib/report.ts`). Chưa có: xuất Excel theo mẫu khách (chờ mẫu), bảng tổng hợp sẵn cho dữ liệu lớn (P5-06).

## Chuyển và xóa mục tiêu, xóa khách hàng

- `PATCH /api/sites/:id` nhận thêm `customerId`: chuyển mục tiêu sang khách hàng khác, **chỉ quản trị hệ thống** (người khác 403; gửi lại đúng khách hàng hiện tại thì không tính là chuyển). Khách hàng đích phải tồn tại (404), `groupName` đặt về `null` vì nhóm thuộc khách hàng cũ. Ghi audit `site.update`.
- `DELETE /api/sites/:id` (quyền `sites.write`, mục tiêu trong phạm vi): 204 khi không còn dữ liệu con: lịch ca, lượt chấm, công ngày, lệnh điều động (đến/đi), cảnh báo, cán bộ được giao, nhân viên biên chế, định biên. Vị trí gác còn trống và cấu hình khóa công của mục tiêu xóa kèm. Còn dữ liệu → 409 `{ code: "has_children", message }` nêu loại và số lượng; nên ngừng hoạt động (`isActive: false`) thay vì xóa. Audit `site.delete`.
- `DELETE /api/customers/:id` (quyền `sites.write`): 204 khi khách hàng chưa có mục tiêu nào (tính cả mục tiêu ngoài phạm vi người xóa), ngược lại 409 `has_children`. Audit `customer.delete`.

## Báo cáo bổ sung và cảnh báo phụ

Tất cả theo phạm vi quyền; cần `reports.read` hoặc `timesheet.read`; ngày `YYYY-MM-DD`; khoảng ngày tối đa 93. Bộ lọc `orgUnitId` (lấy cả cây con), `customerId`, `siteId` chỉ thu hẹp phạm vi.

- `GET /api/reports/staffing?date&orgUnitId&customerId&siteId` → `{ date, rows: [{ siteId, siteName, customerName, shift: { id, name }, postId, postName, required, rostered, checkedIn, shortage, surplus }] }`. `required` = tổng định biên của vị trí × ca đang hiệu lực đúng thứ trong tuần; `rostered` = số người đã xếp ca (lịch `planned`); `checkedIn` = trong đó đã có lượt vào hiệu lực; `shortage = max(0, required - rostered)`, `surplus = max(0, rostered - required)`. Dựa lịch ca nên dùng được cho ngày tương lai/quá khứ. Hàng chưa có định biên mà có người xếp: `required: null`, `shortage: 0`, `surplus: 0`; vị trí chưa gán: `postId: null`.
- `GET /api/dispatches?from&to&siteId` (thêm vào danh sách điều động): lọc theo ngày bắt đầu và theo mục tiêu nhận hoặc nguồn.
- `GET /api/reports/reinforcements?from&to&orgUnitId&customerId&siteId` → `{ byToSite: [{ siteId, siteName, people, orders }], items: [{ id, employeeId, fullName, fromSiteId, fromSiteName, toSiteId, toSiteName, fromAt, toAt, workDate, status, reason }] }`; tính lệnh `active` và `draft` tới mục tiêu trong phạm vi, bỏ lệnh đã hủy.
- `GET /api/reports/workforce-changes?from&to&orgUnitId` → `{ summary: { hired, left, transferred, byReason: { resigned, abandoned, terminated, contract_end } }, items: [{ type: hire|leave|transfer, employeeId, fullName, date, reason?, note?, fromUnit?, toUnit?, fromSiteId?, toSiteId? }] }` từ `employment_periods` (bắt đầu/kết thúc trong kỳ) và `assignments` (biên chế mới ở mục tiêu khác với biên chế trước đó; `fromUnit`/`toUnit` là tên mục tiêu). Nhân viên theo phạm vi quyền; không có CCCD.
- `GET /api/reports/violations?from&to&orgUnitId&customerId&siteId&kind` → `{ summary: { late, early, absent, missing_in, missing_out, double_checkin, out_of_geofence, officer_manual_heavy, abandon_suspect }, truncated, items: [{ kind, workDate, siteId, siteName, employeeId, fullName, minutes?, detail? }] }`: đi muộn/về sớm (kèm số phút), vắng, thiếu chấm từ `attendance_days` cộng các cảnh báo phụ. Với `officer_manual_heavy`, `fullName` là người chấm (tài khoản). Tối đa 5000 dòng (`truncated`).
- Worker (`scan-alerts`, mỗi phút) quét thêm: `out_of_geofence` (lượt chấm có cờ ngoài vùng, mỗi người/mục tiêu/ngày một cảnh báo), `double_checkin` (vào hai mục tiêu khác nhau trong 12 giờ, chưa hủy), `officer_manual_heavy` (một người chấm ≥ `ALERT_MANUAL_HEAVY_PER_DAY` lượt chọn tay trong ngày, mặc định 8, báo cấp 2), `abandon_suspect` (≥ `ALERT_ABANDON_DAYS` ca đã khóa liên tiếp ở trạng thái vắng, mặc định 3, báo cấp 2). Chạy lặp không trùng; leo thang và xử lý (`ack`/`close`) như cảnh báo thủng vị trí.

## Đề án ca trực (D3)

### Loại hình ca
`shift_templates.kind` ∈ `h24 | day12 | night12 | shift8 | office | reinforce | escort | special` (mặc định `special`). `POST`/`PATCH /api/shift-templates` nhận `kind`, `GET` trả `kind`. Migration backfill đoán theo giờ: công trả ≥ 23h → `h24`; 11-13h trong ngày → `day12`, qua đêm → `night12`; 7-9h → `shift8`; còn lại `special`. Loại hình chỉ để lọc/báo cáo, không đổi cách tính công.

### Bàn giao ca
Bảng `shift_handovers` (ca giao → ca nhận, ngày công, vị trí gác tùy chọn, quân số giao/nhận, ghi chú thiết bị, sự việc, tóm tắt; `draft` → `confirmed`).
- `POST /api/handovers` (quyền `attendance.write`, mục tiêu trong phạm vi): `{ siteId, postId?, workDate, fromShiftTemplateId, toShiftTemplateId, headcountOut, headcountIn, equipmentNote?, incidentNote?, summary? }`; hai ca phải khác nhau, vị trí gác thuộc mục tiêu. Audit `handover.create`.
- `GET /api/handovers?siteId&from&to&status&page&pageSize` (quyền `roster.read`, theo phạm vi mục tiêu), `GET /api/handovers/:id`: trả kèm tên mục tiêu, ca, vị trí, người lập, người xác nhận.
- `POST /api/handovers/:id/confirm`: người có `attendance.write` hoặc `roster.write` trong phạm vi, **không phải người lập** (403); xác nhận lần hai 409. Audit `handover.confirm`.
- Worker (`scan-alerts`) nhắc cán bộ phụ trách mục tiêu (thông báo `handover_unconfirmed`) một lần khi phiếu quá 30 phút chưa xác nhận.

### QR tại mục tiêu
- `sites.qr_token` (64 ký tự, duy nhất; backfill cho mục tiêu cũ, sinh ngẫu nhiên khi tạo). **Không** có trong danh sách/chi tiết/tạo/sửa mục tiêu.
- `GET /api/sites/:id/qr` (quyền `sites.read`, mục tiêu trong phạm vi) → `{ token, siteCode, siteName }`, mỗi lần xem ghi `access_logs` (entity `site`, field `qr_token`). `POST /api/sites/:id/qr/rotate` (quyền `sites.write`) → mã mới, mã cũ vô hiệu ngay, audit `site.qr_rotate`.
- `POST /api/attendance/events` nhận thêm `siteQrToken` (tùy chọn): có thì phải khớp mục tiêu `siteId`, sai → 422 `wrong_site_qr`; không gửi thì chấm như cũ (chưa bắt buộc).

## Báo cáo thống kê dạng bảng (D6)

Một khuôn chung cho các báo cáo bắt buộc của đề án. Chỉ đọc dữ liệu, không thêm bảng. Quyền `reports.read`, mọi báo cáo theo phạm vi quyền; khoảng ngày tối đa 93 ngày.
- `GET /api/report-tables`: danh mục báo cáo và các mục "Sắp có" (`quality` chờ D4, `cost` chờ C5).
- `GET /api/report-tables/:type?from&to&orgUnitId&customerId&siteId&compare=1&format=xlsx`. `compare=1` thêm kỳ liền trước (dài bằng kỳ đang xem) vào cột có `compare` dưới dạng `<cột>Prev`; `format=xlsx` tải Excel. Web in PDF bằng hộp thoại in của trình duyệt.
- `recruitment`: tuyển mới, nghỉ việc (theo lý do), tăng giảm ròng theo đơn vị của nhân viên.
- `site-stability`: mỗi mục tiêu có số bảo vệ, người mới (chưa từng có công tại mục tiêu), người ngừng (có công ở kỳ trước, kỳ này không), lượt công, % ổn định = công của người gác đều (đi ít nhất nửa số ngày có chấm công tại mục tiêu) / tổng công.
- `overtime`: giờ làm thực tế vượt `paidHours` của mẫu ca, cộng các ngày vượt, theo từng bảo vệ (từ `attendance_days.workedMinutes`).
- `contract-vs-actual`: công hợp đồng = số vị trí × ngày dòng hiệu lực (đúng lịch dịch vụ, chưa trừ ngày lễ) × công của mẫu ca (hoặc giờ dịch vụ/8 nếu dòng chưa chọn ca); công thực tế = tổng `workUnits` công ngày tại mục tiêu.
- `method-rate`: số lượt chấm vào/ra theo phương thức (khuôn mặt, QR, chọn tay, từ xa) của từng cán bộ chấm; lượt đã hủy (`void`) không tính.

### Ký hiệu công và các loại nghỉ
- `RosterAbsence` = `leave` (P), `absent` (VC), `sick` (O), `unpaid` (KL), `training` (DT), `swapped`. Ca có `leave/sick/unpaid/training` ra trạng thái công ngày `leave` (không tính công, không phải vắng). Migration `20261212600000_roster_absence_kinds`.
- Đơn `leave`: `proposed.leaveKind` ∈ `paid` (mặc định → `leave`) | `sick` | `unpaid` | `training`; duyệt xong các ca trong khoảng nhận đúng loại, ca xếp thêm vào khoảng nghỉ đã duyệt cũng nhận đúng loại. `POST /api/attendance/roster/:id/absence` nhận `kind` ∈ `leave|absent|sick|unpaid|training`.
- `GET /api/timesheet`: mỗi ô (ca) có thêm `symbol`. Thứ tự ưu tiên: `L` ngày lễ (trừ khi đã có công) > `P/O/KL/DT` theo loại nghỉ > `GT` đang có đơn giải trình chờ duyệt > `MC` thiếu vào/ra > `VC` vắng > `BS` có lượt chấm bổ sung đã duyệt (`adjust_in/out`) > `TC` ca điều động hoặc ca ngoài lịch > `X` làm việc bình thường. Ca chưa có công ngày và không nghỉ → `null`. `N` (nghỉ theo lịch) = ngày không có ca → ô trống, web tự suy ra.

## Thông báo qua lại giữa chấm công và quản trị
Thông báo trong ứng dụng (chuông) và Web Push dùng chung một payload; `kind: 'event'` + `event` là các sự kiện nghiệp vụ bên dưới (chữ hiện ở `EVENT_TEXT`, `packages/shared/src/notifications.ts`, nên cả hai phía giống nhau). Người thực hiện không nhận thông báo của chính mình. Gửi lỗi không làm hỏng thao tác chính.

| Sự kiện | Ai thực hiện | Ai nhận |
|---|---|---|
| Cảnh báo thủng vị trí, thiếu chấm ra, chấm trùng, ngoài bán kính, chọn tay nhiều, nghi nghỉ ngang (đã có) | hệ thống | cán bộ mục tiêu, leo thang lên hành chính, lãnh đạo |
| Xin người bù (đã có) | cán bộ | hành chính |
| Đơn giải trình / nghỉ phép / đổi ca: chờ duyệt, đã quyết định, lịch ca đổi (đã có) | cán bộ, hành chính | người duyệt bước kế, người lập, cán bộ mục tiêu |
| `dispatch_pending` lệnh điều động chờ xác nhận (người thuộc quản lý khác) | cán bộ/hành chính | hành chính quản lý nhân viên, cán bộ mục tiêu nguồn |
| `dispatch_created` lệnh có hiệu lực ngay | người tạo | cán bộ mục tiêu nhận và nguồn, hành chính chi nhánh mục tiêu nhận |
| `dispatch_confirmed` xác nhận lệnh | bên quản lý nhân viên | người tạo lệnh, cán bộ và hành chính mục tiêu nhận |
| `dispatch_cancelled` hủy/từ chối lệnh | một trong các bên | người tạo, cán bộ hai mục tiêu, bên quản lý nhân viên |
| `roster_updated` xếp/hủy ca | hành chính | cán bộ mục tiêu, chính nhân viên có tài khoản |
| `absence_marked` báo nghỉ không phép | cán bộ | hành chính chi nhánh |
| `shift_swapped` đổi người trực tại ca | cán bộ | hành chính chi nhánh, người trực thay |
| `handover_created` / `handover_confirmed` bàn giao ca | cán bộ | cán bộ + hành chính mục tiêu / người lập phiếu |
| `period_draft_closed` / `period_closed` / `period_reopened` kỳ công | kế toán/hành chính | hành chính, kế toán, lãnh đạo đơn vị, admin |
| `complaint_created`, `incident_created`, `commendation_created`, `inspection_created` | quản lý chất lượng | cán bộ + hành chính mục tiêu |
| `complaint_updated`, `incident_updated` tiếp nhận/đóng | quản lý | người lập, cán bộ + hành chính mục tiêu |
| `qr_rotated` đổi mã QR | admin | cán bộ mục tiêu (cần in lại) |
| `account_pending` nhân viên tự đăng ký | nhân viên | admin, trưởng phòng nhân sự |

## Nhân sự mở rộng (D1)
Migration `20261212700000_hr_extended` (cần `pnpm db:deploy`).
- **Hợp đồng lao động** (`labor_contracts`, khác hợp đồng dịch vụ): `GET /api/employees/:id/labor-contracts` (`people.read`); `POST` cùng đường dẫn (`people.write`): `{ contractNo, type: probation|fixed_term|indefinite|seasonal, startDate, endDate?, salaryNote?, fileKey? }` (không thời hạn thì không có `endDate`, còn lại bắt buộc); `PATCH /api/labor-contracts/:id` (kèm `status: active|expired|terminated`); `GET /api/labor-contracts/expiring?days=30|60|90&page&pageSize` (hợp đồng còn hiệu lực sắp hết hạn, kèm `daysLeft`, theo phạm vi quyền). Worker `labor-contract-expiry` (6 giờ/lần): nhắc hành chính chi nhánh ở mốc 90/60/30 ngày (thông báo `kind: 'labor_contract_expiring'`, mỗi mốc một lần) và chuyển hợp đồng quá hạn sang `expired`. Chưa có API tải file hợp đồng (`fileKey` do web gửi nếu dùng lưu trữ chung).
- **Dự phòng**: `employees.status = standby`; `GET /employees?status=standby`; `PATCH /employees/:id { status: 'standby' | 'active' }`. Nhân viên dự phòng chưa gắn biên chế/ca.
- **Thể chất** trên hồ sơ: `PATCH /employees/:id` nhận `heightCm` (100-250), `weightKg`, `healthCheckedAt`, `healthNote` (cần `people.sensitive.read`; mã hóa cột; không ghi nguyên văn vào nhật ký). `GET /employees/:id` trả các trường này, `healthNote` chỉ trả cho người có quyền nhạy cảm.
- **Tiếp nhận**: `POST /employees` với `onboarding: true` tạo hồ sơ `pending` (CCCD đang chờ duyệt không nộp lại được). `POST /employees/:id/approve { note?, standby? }` → `active` (hoặc `standby`); `POST /employees/:id/reject { note }` (bắt buộc ghi lý do) → `rejected`. Hồ sơ `pending/rejected` không sửa trạng thái bằng PATCH. Ghi chú nằm ở `onboardingNote`.
- **Nghỉ việc**: `POST /employees/:id/terminate { endDate, endReason: resigned|abandoned|terminated|contract_end, note? }` (`people.write`): đóng kỳ làm việc, kết thúc biên chế và hợp đồng lao động đang hiệu lực (`terminated`), hủy ca đã xếp sau ngày nghỉ chưa có lượt chấm, xoay mã QR (thẻ cũ vô hiệu), khóa tài khoản gắn với nhân viên; trạng thái `abandoned` nếu lý do bỏ việc, còn lại `resigned`. `GET /employees/resigned?from&to&reason&q&page&pageSize` trả các kỳ làm việc đã đóng (họ tên, mã, đơn vị, ngày vào, ngày nghỉ, lý do, ghi chú).

## Tiêu chuẩn khách hàng khi điều động (D2)
Migration `20261212800000_site_standards`; quyền mới `dispatch.exception` cho hr_head và hr_branch (cần `pnpm db:seed` để cập nhật vai trò).
- `GET /api/sites/:id/standards` (`sites.read`) và `PUT /api/sites/:id/standards` (`sites.write`): `{ minAge?, maxAge?, minHeightCm?, minExperienceMonths?, requiredCertTypeIds?: string[] (loại chứng chỉ phải còn hạn), note?, enforcement: 'block'|'warn' }`. Chưa cấu hình = không ràng buộc (`configured: false`, `enforcement: 'warn'`).
- `GET /api/dispatches/check?employeeId&siteId&from` (`dispatch.write`) → `{ ok, unmet: [{ code: age|height|experience|certificate, label, detail }], enforcement: 'block'|'warn'|null }`. Tuổi tính theo ngày `from` (mặc định hôm nay), kinh nghiệm = tổng các kỳ làm việc đến ngày đó, chứng chỉ phải còn hạn vào ngày đó. Thiếu ngày sinh/chiều cao tính là chưa đạt ("Chưa có ...").
- `POST /api/dispatches`: `warn` cho qua và lưu `standardUnmet` vào lệnh; `block` mà chưa đạt thì 422 `{ code: 'standard_unmet', unmet }`, trừ khi gửi `exceptionApproved: true` + `exceptionReason` (≥ 5 ký tự) bởi người có `dispatch.exception` (admin có sẵn) → qua, lưu `exceptionReason`/`exception_by`, ghi nhật ký. Danh sách `GET /dispatches` trả thêm `standardUnmet` (mảng, rỗng nếu đạt) và `exceptionReason`.

## Quản lý ca thay thế (D11)
Migration `20261213000000_shift_replacements`; bảng `shift_replacements` (một ca vắng một yêu cầu, `roster_entry_id` duy nhất). Quyền `dispatch.write`, phạm vi theo mục tiêu của ca.
- Trạng thái: `open` cần thay → `proposed` đã chọn người, lệnh điều động chờ bên quản lý người đó xác nhận → `confirmed` lệnh có hiệu lực → `covered` người thay đã chấm vào (tự chuyển khi đọc danh sách, bỏ qua lượt chấm đã hủy). Đóng tay: `unfilled` (không thay được, bắt buộc ghi lý do) hoặc `cancelled`. Tạo lại yêu cầu cho ca đã `unfilled`/`cancelled` thì mở lại.
- Tự sinh `open` (nguồn `leave_request`) khi duyệt đơn nghỉ phép cho từng ca chưa kết thúc (`ensureReplacement` trong `applyLeave`). Tạo tay (nguồn `manual`): ca bỏ, nghỉ ngang.
- `GET /api/replacements?status=active|open|proposed|confirmed|covered|unfilled|cancelled&siteId&from&to` sắp theo hạn; `overdue` = còn `open`/`proposed` mà quá `deadlineAt` (mặc định 2 giờ trước giờ vào ca, hằng số `REPLACEMENT_DEADLINE_MIN`, chờ khách xác nhận Q23).
- `POST /api/replacements` `{ rosterEntryId, reason: leave|sick|absent|no_show|other, note? }`.
- `GET /api/replacements/:id/candidates?q&limit`: dùng chung gợi ý điều động (rảnh, gần mục tiêu, cùng chi nhánh) kèm `standardOk`, `standardUnmet`, `enforcement` (D2), bỏ người vắng.
- `POST /api/replacements/:id/assign` `{ employeeId, exceptionApproved?, exceptionReason? }`: tạo lệnh điều động tới mục tiêu của ca (`replacesEmployeeId` = người vắng), có hiệu lực ngay nếu người thay thuộc phạm vi của bạn, ngược lại `proposed`. Chọn lại người khác thì hủy lệnh cũ. Chưa đạt tiêu chuẩn mục tiêu thì 422 `standard_unmet` như điều động.
- `POST /api/replacements/:id/confirm` (xác nhận lệnh chờ), `POST /api/replacements/:id/close` `{ status: unfilled|cancelled, note? }` (hủy lệnh điều động nếu chưa có lượt chấm).
- Nhật ký: `replacement.create|assign|confirm|unfilled|cancelled|covered`. Chưa làm: thông báo đẩy khi quá hạn, tự sinh yêu cầu từ cảnh báo thủng vị trí (`no_show`), chọn người từ nhân sự dự phòng (phải chuyển sang đang làm trước), báo cáo tỷ lệ thay kịp.
